import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { createServer as createTCPServer, type Socket } from 'node:net';
import { randomBytes } from 'node:crypto';
import { createServer as createTLSServer } from 'node:tls';
import { describe, expect, it } from 'vitest';
import { BER } from '@wildboar/asn1/functional';
import {
    DirectoryBindArgument, DirectoryBindResult,
    _encode_DirectoryBindArgument, _encode_DirectoryBindResult,
} from '@wildboar/x500/DirectoryAbstractService';
import { id_ac_directoryAccessAC } from '@wildboar/x500/DirectoryOSIProtocols';
import { rose_from_url } from './utils.js';
import { createSocketITOTConnection } from '@wildboar/osi-net';
import { rose_transport_from_itot_stack } from './itot.js';

describe('X.500 client sans-I/O ITOT transport', () => {
    it.each(['itot', 'itots'] as const)(
        'sends a connection request over %s even when bind is requested before connect',
        async (protocol) => {
            let accepted: Socket | undefined;
            let resolvePacket!: (packet: Buffer) => void;
            const packet = new Promise<Buffer>((resolve) => { resolvePacket = resolve; });
            const receive = (socket: Socket) => {
                accepted = socket;
                let bytes = Buffer.alloc(0);
                socket.on('data', (chunk: Buffer) => {
                    bytes = Buffer.concat([bytes, chunk]);
                    if (bytes.length >= 4 && bytes.length >= bytes.readUInt16BE(2)) {
                        resolvePacket(bytes);
                    }
                });
            };
            const server = protocol === 'itots'
                ? createTLSServer({
                    key: readFileSync(new URL('../../../../test/pki/dsa1.key.pem', import.meta.url)),
                    cert: readFileSync(new URL('../../../../test/pki/dsa1.crt', import.meta.url)),
                }, receive)
                : createTCPServer(receive);
            await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
            const address = server.address();
            if (!address || typeof address === 'string') throw new Error('No TCP address');
            const rose = rose_from_url(`${protocol}://127.0.0.1:${address.port}`,
                undefined, undefined, { rejectUnauthorized: false });
            if (!rose) throw new Error('Unable to create ROSE transport');
            try {
                rose.write_bind({
                    protocol_id: id_ac_directoryAccessAC,
                    parameter: _encode_DirectoryBindArgument(
                        new DirectoryBindArgument(undefined, undefined), BER,
                    ),
                });
                const bytes = await packet;
                expect(bytes[0]).toBe(3);
                expect(bytes.readUInt16BE(2)).toBe(bytes.length);
                expect(bytes[5] & 0xf0).toBe(0xe0); // CR TPDU
            } finally {
                rose.socket?.destroy();
                accepted?.destroy();
                await new Promise<void>((resolve) => server.close(() => resolve()));
            }
        },
    );

    it.each(['itot', 'itots'] as const)(
        'binds through rose_from_url to a sans-I/O responder over %s',
        async (protocol) => {
            let accepted: Socket | undefined;
            let binds = 0;
            const accept = (socket: Socket) => {
                accepted = socket;
                socket.pause();
                const connection = createSocketITOTConnection(socket, randomBytes, {
                    sessionCaller: false, transportCaller: false,
                });
                const rose = rose_transport_from_itot_stack(connection.stack);
                rose.events.on('bind', (request) => {
                    binds++;
                    rose.write_bind_result({
                        protocol_id: request.protocol_id,
                        parameter: _encode_DirectoryBindResult(new DirectoryBindResult(), BER),
                    });
                });
                connection.startReading();
            };
            const server = protocol === 'itots'
                ? createTLSServer({
                    key: readFileSync(new URL('../../../../test/pki/dsa1.key.pem', import.meta.url)),
                    cert: readFileSync(new URL('../../../../test/pki/dsa1.crt', import.meta.url)),
                }, accept)
                : createTCPServer(accept);
            await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
            const address = server.address();
            if (!address || typeof address === 'string') throw new Error('No TCP address');
            const rose = rose_from_url(`${protocol}://127.0.0.1:${address.port}`,
                undefined, undefined, { rejectUnauthorized: false });
            if (!rose) throw new Error('Unable to create ROSE transport');
            try {
                const response = await rose.bind({
                    protocol_id: id_ac_directoryAccessAC,
                    parameter: _encode_DirectoryBindArgument(
                        new DirectoryBindArgument(undefined, undefined), BER,
                    ),
                    timeout: 2000,
                });
                expect(binds).toBe(1);
                expect(response).toHaveProperty('result');
                expect(rose.is_bound).toBe(true);
            } finally {
                rose.socket?.destroy();
                accepted?.destroy();
                await new Promise<void>((resolve) => server.close(() => resolve()));
            }
        },
    );
});
