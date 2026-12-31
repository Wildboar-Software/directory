import { Buffer } from 'node:buffer';
import { EventEmitter } from 'node:events';
import type { Socket } from 'node:net';
import { vi } from 'vitest';
import { ITOTSocket, MAX_TPKT_LENGTH, TPKT_VERSION } from './tpkt.js';

function frame(payload: Buffer, version: number = TPKT_VERSION, reserved = 0): Buffer {
    const header = Buffer.alloc(4);
    header[0] = version;
    header[1] = reserved;
    header.writeUint16BE(header.length + payload.length, 2);
    return Buffer.concat([header, payload]);
}

function socketStub(): Socket {
    return Object.assign(new EventEmitter(), {
        end: vi.fn(),
        cork: vi.fn(),
        write: vi.fn(),
        uncork: vi.fn(),
    }) as unknown as Socket;
}

describe('ITOTSocket TPKT framing', () => {
    it('buffers a partial frame and emits its payload when complete', () => {
        const socket = socketStub();
        const network = new ITOTSocket(socket);
        const received: Buffer[] = [];
        network.on('NSDU', (nsdu) => received.push(nsdu));
        const packet = frame(Buffer.from([0x02, 0x00, 0x00]));

        network.receiveData(packet.subarray(0, 3));
        expect(received).toHaveLength(0);
        expect(socket.end).not.toHaveBeenCalled();

        network.receiveData(packet.subarray(3));
        expect(received).toEqual([Buffer.from([0x02, 0x00, 0x00])]);
        expect(socket.end).not.toHaveBeenCalled();
    });

    it('emits multiple complete frames from one read', () => {
        const network = new ITOTSocket(socketStub());
        const received: Buffer[] = [];
        network.on('NSDU', (nsdu) => received.push(nsdu));

        network.receiveData(Buffer.concat([
            frame(Buffer.from([0x01, 0x02, 0x03])),
            frame(Buffer.from([0x04, 0x05, 0x06])),
        ]));

        expect(received).toEqual([
            Buffer.from([0x01, 0x02, 0x03]),
            Buffer.from([0x04, 0x05, 0x06]),
        ]);
    });

    it('handles byte-by-byte input followed by a coalesced partial frame', () => {
        const network = new ITOTSocket(socketStub());
        const received: Buffer[] = [];
        network.on('NSDU', (nsdu) => received.push(nsdu));
        const payload = Buffer.alloc(8192, 0x5a);
        const packet = frame(payload);
        for (const byte of packet) {
            network.receiveData(Buffer.from([byte]));
        }

        const next = frame(Buffer.from([1, 2, 3]));
        const last = frame(Buffer.from([4, 5, 6]));
        network.receiveData(Buffer.concat([next, last.subarray(0, 5)]));
        expect(received).toEqual([payload, Buffer.from([1, 2, 3])]);
        network.receiveData(last.subarray(5));
        expect(received).toEqual([payload, Buffer.from([1, 2, 3]), Buffer.from([4, 5, 6])]);
    });

    it('does not emit a preceding frame if the same read contains an invalid header', () => {
        const socket = socketStub();
        const network = new ITOTSocket(socket);
        const received = vi.fn();
        network.on('NSDU', received);
        network.receiveData(Buffer.concat([
            frame(Buffer.from([1, 2, 3])),
            Buffer.from([3, 0, 0, 0]),
        ]));
        expect(socket.end).toHaveBeenCalledOnce();
        expect(received).not.toHaveBeenCalled();
    });

    it('discards a partial packet when the socket closes', () => {
        const socket = socketStub();
        const network = new ITOTSocket(socket);
        const received = vi.fn();
        network.on('NSDU', received);
        const packet = frame(Buffer.from([1, 2, 3]));
        network.receiveData(packet.subarray(0, 5));
        socket.emit('close', false);
        network.receiveData(packet.subarray(5));
        expect(received).not.toHaveBeenCalled();
    });

    it.each([
        ['zero length', Buffer.from([3, 0, 0, 0])],
        ['length below minimum', Buffer.from([3, 0, 0, 6])],
        ['invalid version', frame(Buffer.from([1, 2, 3]), 2)],
        ['nonzero reserved byte', frame(Buffer.from([1, 2, 3]), 3, 1)],
    ])('ends the connection on %s', (_reason, packet) => {
        const socket = socketStub();
        const network = new ITOTSocket(socket);
        const received = vi.fn();
        network.on('NSDU', received);

        network.receiveData(packet);

        expect(socket.end).toHaveBeenCalledOnce();
        expect(received).not.toHaveBeenCalled();
        network.receiveData(frame(Buffer.from([1, 2, 3])));
        expect(received).not.toHaveBeenCalled();
    });

    it('compares the configured maximum with payload length, not total frame length', () => {
        const socket = socketStub();
        const network = new ITOTSocket(socket);
        network.max_nsdu_size = 3;
        const received: Buffer[] = [];
        network.on('NSDU', (nsdu) => received.push(nsdu));

        network.receiveData(frame(Buffer.from([1, 2, 3])));

        expect(received).toEqual([Buffer.from([1, 2, 3])]);
        expect(socket.end).not.toHaveBeenCalled();
    });

    it('rejects a payload that exceeds the configured maximum', () => {
        const socket = socketStub();
        const network = new ITOTSocket(socket);
        network.max_nsdu_size = 2;

        network.receiveData(frame(Buffer.from([1, 2, 3])));

        expect(socket.end).toHaveBeenCalledOnce();
    });

    it('accepts the largest TPKT frame and rejects an oversized outbound NSDU', () => {
        const socket = socketStub();
        const network = new ITOTSocket(socket);
        const payload = Buffer.alloc(MAX_TPKT_LENGTH - 4);
        const received = vi.fn();
        network.on('NSDU', received);

        network.receiveData(frame(payload));
        expect(received).toHaveBeenCalledOnce();
        expect(received).toHaveBeenCalledWith(payload);

        expect(() => network.writeNSDU(Buffer.alloc(MAX_TPKT_LENGTH - 3)))
            .toThrow(RangeError);
    });
});
