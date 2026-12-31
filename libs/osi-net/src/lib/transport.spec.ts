import { Buffer } from 'node:buffer';
import {
    createTransportConnection,
    decode_CC,
    decode_CR,
    dispatch_TDTreq,
    dispatch_CR,
    dispatch_DT,
    dispatch_NDISind,
    encode_CR,
    NetworkLayerService,
    PC_TPDU_PREF_MAX_TPDU_SIZE,
    TPDU_PARSE_MALFORMED_PARAMETER,
    TransportConnectionState,
} from './transport.js';

function connectionRequest(
    tpduCode: number,
    sizeUnits: number,
): Buffer {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(sizeUnits);
    const parameter = Buffer.concat([
        Buffer.from([PC_TPDU_PREF_MAX_TPDU_SIZE, size.length]),
        size,
    ]);
    const fixed = Buffer.from([
        0, // LI
        tpduCode,
        0, 0, // DST-REF
        0, 42, // SRC-REF
        0, // Class 0
    ]);
    fixed[0] = fixed.length - 1 + parameter.length;
    return Buffer.concat([fixed, parameter]);
}

function networkService(
    maxNsduSize: number = 65531,
    writeNsdu: (nsdu: Buffer) => void = () => undefined,
): NetworkLayerService {
    return {
        available: () => true,
        open: () => true,
        openInProgress: () => false,
        transportConnectionsServed: () => 1,
        max_nsdu_size: () => maxNsduSize,
        write_nsdu: writeNsdu,
    };
}

describe('transport TPDU size handling', () => {
    it.each([
        ['CR', decode_CR, 0xE0],
        ['CC', decode_CC, 0xD0],
    ] as const)(
        'decodes a large preferred maximum TPDU size from %s without signed overflow',
        (_name, decoder, code) => {
            const units = 0x0100_0000;
            const result = decoder(connectionRequest(code, units));

            expect(Array.isArray(result)).toBe(true);
            if (Array.isArray(result)) {
                expect(result[1].preferred_max_tpdu_size).toBe(units * 128);
            }
        },
    );

    it.each([
        ['CR', decode_CR, 0xE0],
        ['CC', decode_CC, 0xD0],
    ] as const)(
        'rejects a zero preferred maximum TPDU size in %s',
        (_name, decoder, code) => {
            expect(decoder(connectionRequest(code, 0)))
                .toBe(TPDU_PARSE_MALFORMED_PARAMETER);
        },
    );

    it('rejects invalid local size limits when constructing a connection', () => {
        expect(() => createTransportConnection(networkService(), 0, 128))
            .toThrow(RangeError);
        expect(() => createTransportConnection(networkService(), 1024, 0))
            .toThrow(RangeError);
        expect(() => createTransportConnection(networkService(), 1024, 127))
            .toThrow(RangeError);
    });

    it('does not enter a non-advancing segmentation loop when no payload fits', () => {
        let disconnectRequests = 0;
        const connection = createTransportConnection(networkService(3));
        connection.state = TransportConnectionState.OPEN;
        connection.outgoingEvents.on('NDISreq', () => disconnectRequests++);

        dispatch_TDTreq(connection, Buffer.from([1]));

        expect(disconnectRequests).toBe(1);
    });

    it('keeps a large peer size positive and can segment data using it', () => {
        const writes: Buffer[] = [];
        const connection = createTransportConnection(
            networkService(65531, (nsdu) => writes.push(nsdu)),
        );
        const parsed = decode_CR(connectionRequest(0xE0, 0x0100_0000));
        expect(Array.isArray(parsed)).toBe(true);
        if (!Array.isArray(parsed)) return;

        dispatch_CR(connection, parsed[1]);
        expect(connection.max_tpdu_size).toBe(0x0100_0000 * 128);

        connection.state = TransportConnectionState.OPEN;
        dispatch_TDTreq(connection, Buffer.alloc(65530));
        expect(writes.length).toBeGreaterThan(0);
        expect(writes.length).toBeLessThan(4);
    });

    it('rejects preferred maximum sizes that cannot be encoded', () => {
        expect(() => encode_CR({
            cdt: 0,
            class_option: 0,
            dstRef: 0,
            srcRef: 42,
            user_data: Buffer.alloc(0),
            preferred_max_tpdu_size: 0,
        })).toThrow(RangeError);
        expect(() => encode_CR({
            cdt: 0,
            class_option: 0,
            dstRef: 0,
            srcRef: 42,
            user_data: Buffer.alloc(0),
            preferred_max_tpdu_size: 128 * 0x1_0000_0000,
        })).toThrow(RangeError);
    });

    it('rounds a local preferred TPDU maximum down to an encodable value', () => {
        const encoded = encode_CR({
            cdt: 0,
            class_option: 0,
            dstRef: 0,
            srcRef: 42,
            user_data: Buffer.alloc(0),
            preferred_max_tpdu_size: 65530,
        });
        const decoded = decode_CR(encoded);

        expect(Array.isArray(decoded)).toBe(true);
        if (Array.isArray(decoded)) {
            expect(decoded[1].preferred_max_tpdu_size).toBe(65408);
        }
    });
});

describe('transport TSDU reassembly', () => {
    it('reassembles fragments, resets before indication, and keeps results independent', () => {
        const connection = createTransportConnection(networkService(), 4096);
        connection.state = TransportConnectionState.OPEN;
        const received: Buffer[] = [];
        connection.outgoingEvents.on('TSDU', (data) => {
            expect(connection.dataReassembly).toBeUndefined();
            received.push(data);
        });
        const fragment = Buffer.from([0x42]);
        for (let i = 0; i < 4096; i++) {
            dispatch_DT(connection, {
                roa: false, nr: 0, eot: i === 4095, user_data: fragment,
            });
        }
        expect(received).toEqual([Buffer.alloc(4096, 0x42)]);
        dispatch_DT(connection, {
            roa: false, nr: 0, eot: true, user_data: Buffer.from([7]),
        });
        expect(received).toEqual([Buffer.alloc(4096, 0x42), Buffer.from([7])]);
    });

    it('discards partial data on overflow and disconnect', () => {
        const connection = createTransportConnection(networkService(), 3);
        connection.state = TransportConnectionState.OPEN;
        const disconnect = vi.fn();
        connection.outgoingEvents.on('NDISreq', disconnect);
        const segment = { roa: false, nr: 0, eot: false, user_data: Buffer.from([1, 2]) };
        dispatch_DT(connection, segment);
        expect(connection.dataReassembly?.view()).toEqual(Buffer.from([1, 2]));
        dispatch_DT(connection, segment);
        expect(disconnect).toHaveBeenCalledOnce();
        expect(connection.dataReassembly).toBeUndefined();

        dispatch_DT(connection, segment);
        dispatch_NDISind(connection);
        expect(connection.dataReassembly).toBeUndefined();
    });
});
