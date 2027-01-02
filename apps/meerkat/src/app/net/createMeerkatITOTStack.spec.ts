import { Buffer } from 'node:buffer';
import { EventEmitter } from 'node:events';
import { createConnection, createServer, type Socket } from 'node:net';
import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
    dispatch_A_ASCreq, dispatch_A_ASCrsp_accept,
    PresentationLayerState, TableA2AssociationState, createSocketITOTConnection,
} from '@wildboar/osi-net';
import {
    AARQ_apdu, AARE_apdu, Associate_result_accepted,
    _encode_AARQ_apdu, _encode_AARE_apdu,
} from '@wildboar/acse';
import { Context_list_Item, PDV_list, Result_list_Item, Result_acceptance } from '@wildboar/copp';
import { ObjectIdentifier } from '@wildboar/asn1';
import { BER } from '@wildboar/asn1/functional';
import { createMeerkatITOTStack } from './createMeerkatITOTStack.js';

class TestSocket extends EventEmitter {
    public destroyed = false;
    public writableLength = 0;
    public write = vi.fn((_data: Buffer) => true);
    public cork = vi.fn();
    public uncork = vi.fn();
    public pause = vi.fn();
    public resume = vi.fn();
    public end = vi.fn();
    public destroy = vi.fn(() => { this.destroyed = true; });
}

const request = {
    cdt: 0,
    class_option: 0,
    dstRef: 0,
    srcRef: 42,
    user_data: Buffer.alloc(0),
};

describe('Meerkat sans-I/O ITOT adapter', () => {
    it('frames outgoing NSDUs and pauses/resumes reads on backpressure', () => {
        const socket = new TestSocket();
        const { stack, startReading } = createMeerkatITOTStack(socket as unknown as Socket);
        startReading();
        expect(socket.resume).toHaveBeenCalledOnce();

        socket.write.mockReturnValueOnce(true).mockReturnValueOnce(false);
        stack.transport.outgoingEvents.emit('CR', request);
        expect(socket.pause).toHaveBeenCalledOnce();
        expect(socket.write).toHaveBeenCalledTimes(2);
        const header = socket.write.mock.calls[0][0];
        const tpdu = socket.write.mock.calls[1][0];
        expect(header).toEqual(new Uint8Array([3, 0, 0, tpdu.length + 4]));
        expect(tpdu[1] & 0xf0).toBe(0xe0);

        socket.emit('drain');
        expect(socket.resume).toHaveBeenCalledTimes(2);
    });

    it('does not resume before Meerkat has finished attaching listeners', () => {
        const socket = new TestSocket();
        const { stack, startReading } = createMeerkatITOTStack(socket as unknown as Socket);
        socket.write.mockReturnValueOnce(false);
        stack.transport.outgoingEvents.emit('CR', request);
        startReading();
        expect(socket.resume).not.toHaveBeenCalled();
        socket.emit('drain');
        expect(socket.resume).toHaveBeenCalledOnce();
    });

    it('terminates a connection before exceeding its output budget', () => {
        const socket = new TestSocket();
        const { stack } = createMeerkatITOTStack(socket as unknown as Socket);
        socket.writableLength = 64 * 1024 * 1024 - 1;
        stack.transport.outgoingEvents.emit('CR', request);
        expect(socket.destroy).toHaveBeenCalledOnce();
        expect(socket.write).not.toHaveBeenCalled();
    });

    it('terminates a connection that never drains', () => {
        vi.useFakeTimers();
        try {
            const socket = new TestSocket();
            const { stack, startReading } = createMeerkatITOTStack(socket as unknown as Socket);
            startReading();
            socket.write.mockReturnValueOnce(false);
            stack.transport.outgoingEvents.emit('CR', request);
            vi.advanceTimersByTime(30_000);
            expect(socket.destroy).toHaveBeenCalledOnce();
        } finally {
            vi.useRealTimers();
        }
    });

    it('drives the protocol machines from a received TPKT', () => {
        const socket = new TestSocket();
        const { startReading } = createMeerkatITOTStack(socket as unknown as Socket, {
            sessionCaller: false, transportCaller: false,
        });
        startReading();
        // A complete class-0 CR TPDU in a TPKT.
        socket.emit('data', Buffer.from([3, 0, 0, 11, 6, 0xe0, 0, 0, 0, 42, 0]));
        expect(socket.write).toHaveBeenCalledTimes(2);
        expect(socket.write.mock.calls[1][0][1] & 0xf0).toBe(0xd0); // CC
    });

    it('exchanges a transport connection request over a real TCP socket', async () => {
        const indication = vi.fn();
        const server = createServer((socket) => {
            socket.pause();
            const { stack, startReading } = createMeerkatITOTStack(socket, {
                sessionCaller: false, transportCaller: false,
            });
            stack.transport.outgoingEvents.on('TCONind', indication);
            startReading();
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        const address = server.address();
        if (!address || typeof address === 'string') {
            throw new Error('No TCP address');
        }
        const client = createConnection({ host: '127.0.0.1', port: address.port });
        try {
            const reply = await new Promise<Buffer>((resolve, reject) => {
                let received = Buffer.alloc(0);
                client.on('error', reject);
                client.once('close', () => reject(new Error('Socket closed before transport confirmation')));
                client.on('data', (data) => {
                    received = Buffer.concat([received, data]);
                    if (received.length >= 4 && received.length >= received.readUInt16BE(2)) {
                        resolve(received);
                    }
                });
                client.on('connect', () => {
                    // Deliberately split the TPKT header across two writes.
                    client.write(Buffer.from([3, 0]));
                    client.write(Buffer.from([0, 11, 6, 0xe0, 0, 0, 0, 42, 0]));
                });
            });
            expect(indication).toHaveBeenCalledOnce();
            expect(indication).toHaveBeenCalledWith(expect.objectContaining({
                dstRef: 0,
                srcRef: 42,
                class_option: 0,
                user_data: Buffer.alloc(0),
            }));
            expect(reply[0]).toBe(3); // TPKT version
            expect(reply[1]).toBe(0); // Reserved
            expect(reply.readUInt16BE(2)).toBe(reply.length);
            expect(reply[4]).toBe(reply.length - 5); // TPDU length indicator
            expect(reply[5]).toBe(0xd0); // CC TPDU, no credit
            expect(reply.readUInt16BE(6)).toBe(42); // Destination is the CR's source reference
            expect(reply[10]).toBe(0); // Class 0
        } finally {
            client.destroy();
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });

    it('establishes an ACSE association with a sans-I/O client', async () => {
        const ber = ObjectIdentifier.fromParts([2, 1, 1]);
        const acse = ObjectIdentifier.fromParts([2, 2, 1, 0, 1]);
        const context = ObjectIdentifier.fromParts([2, 5, 9, 1]);
        const indication = vi.fn((_aarq: AARQ_apdu) => {});
        let acceptingStack: ReturnType<typeof createMeerkatITOTStack>['stack'] | undefined;
        let initiatingStack: ReturnType<typeof createSocketITOTConnection>['stack'] | undefined;
        const server = createServer((socket) => {
            socket.pause();
            const { stack, startReading } = createMeerkatITOTStack(socket, {
                sessionCaller: false, transportCaller: false,
            });
            acceptingStack = stack;
            stack.acse.outgoingEvents.on('A-ASCind', (aarq) => {
                indication(aarq);
                dispatch_A_ASCrsp_accept(stack.acse, new AARE_apdu(
                    undefined, context, Associate_result_accepted, { acse_service_user: 0 },
                ));
            });
            stack.acse.outgoingEvents.on('AARE+', (aare) => {
                stack.acse.presentation.respond_P_CONNECT({
                    presentation_context_definition_result_list: [
                        new Result_list_Item(Result_acceptance, ber, undefined),
                    ],
                    user_data: { fully_encoded_data: [new PDV_list(ber, 1, {
                        single_ASN1_type: _encode_AARE_apdu(aare, BER),
                    })] },
                });
            });
            startReading();
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        const address = server.address();
        if (!address || typeof address === 'string') throw new Error('No TCP address');
        const client = createConnection({ host: '127.0.0.1', port: address.port });
        try {
            const confirmation = await new Promise<AARE_apdu>((resolve, reject) => {
                client.on('error', reject);
                client.once('close', () => reject(new Error('Socket closed before association confirmation')));
                client.on('connect', () => {
                    const connection = createSocketITOTConnection(client, randomBytes);
                    const { stack } = connection;
                    initiatingStack = stack;
                    stack.acse.outgoingEvents.on('A-ASCcnf+', resolve);
                    stack.acse.outgoingEvents.on('A-ASCcnf-', () => reject(new Error('Association rejected')));
                    stack.acse.outgoingEvents.on('P-PABind', () => reject(new Error('Association aborted')));
                    stack.acse.outgoingEvents.on('AARQ', (aarq) => {
                        stack.acse.presentation.request_P_CONNECT({
                            presentation_context_definition_list: [
                                new Context_list_Item(1, acse, [ber]),
                            ],
                            user_data: { fully_encoded_data: [new PDV_list(ber, 1, {
                                single_ASN1_type: _encode_AARQ_apdu(aarq, BER),
                            })] },
                        });
                    });
                    connection.startReading();
                    dispatch_A_ASCreq(stack.acse, new AARQ_apdu(undefined, context));
                });
            });
            expect(indication).toHaveBeenCalledOnce();
            expect(indication.mock.calls[0][0].aSO_context_name.isEqualTo(context)).toBe(true);
            expect(confirmation.result).toBe(Associate_result_accepted);
            expect(confirmation.aSO_context_name.isEqualTo(context)).toBe(true);
            expect(initiatingStack?.acse.state).toBe(TableA2AssociationState.STA5);
            expect(acceptingStack?.acse.state).toBe(TableA2AssociationState.STA5);
            expect(initiatingStack?.presentation.state).toBe(PresentationLayerState.STAt0);
            expect(acceptingStack?.presentation.state).toBe(PresentationLayerState.STAt0);
        } finally {
            client.destroy();
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });

    it('cancels protocol timers when the socket closes', () => {
        vi.useFakeTimers();
        try {
            const socket = new TestSocket();
            const { startReading } = createMeerkatITOTStack(socket as unknown as Socket, {
                sessionCaller: false, transportCaller: false,
            });
            startReading();
            // Establish TP0, then send an unrecognized session SPDU.
            socket.emit('data', Buffer.from([3, 0, 0, 11, 6, 0xe0, 0, 0, 0, 42, 0]));
            socket.emit('data', Buffer.from([3, 0, 0, 9, 2, 0xf0, 0x80, 0x63, 0]));
            expect(vi.getTimerCount()).toBe(1);
            socket.emit('close', false);
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });
});
