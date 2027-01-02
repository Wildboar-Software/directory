import type { Socket } from 'node:net';
import { create_sans_io_stack, type OSIAction, type SansIOStack } from './sans-io.js';
import { ITOTSocket } from './tpkt.js';
import type { OSINetworkingOptions } from '../index.js';

const DRAIN_TIMEOUT_MS = 30_000;
// TODO: Make the outbound queue limit configurable.
const MAX_OUTBOUND_QUEUE_BYTES = 64 * 1024 * 1024;

/** A sans-I/O protocol stack together with its TCP/TPKT framing state. */
export type SocketITOTStack = SansIOStack & { network: ITOTSocket };

export interface SocketITOTConnection {
    stack: SocketITOTStack;
    /** Start receiving only after the application has installed its listeners. */
    startReading(): void;
}

/**
 * Drive an OSI stack over an existing TCP or TLS socket.
 *
 * Protocol output is currently eager. Pause incoming reads on socket
 * backpressure and bound the writable queue; an oversized burst or a peer
 * that does not drain is disconnected rather than buffered indefinitely.
 */
export function createSocketITOTConnection(
    socket: Socket,
    randomBytes: (size: number) => Buffer,
    options?: OSINetworkingOptions,
): SocketITOTConnection {
    const network = new ITOTSocket(socket, MAX_OUTBOUND_QUEUE_BYTES);
    network.max_nsdu_size = options?.max_nsdu_size ?? 65531;
    const timers = new Map<number, NodeJS.Timeout>();
    let blocked = false;
    let readyToRead = false;
    let closing = false;
    let drainTimer: NodeJS.Timeout | undefined;
    let stack: SansIOStack;

    const handleAction = (action: OSIAction): void => {
        switch (action.type) {
            case 'sendNSDU': {
                if (closing || socket.destroyed) {
                    return;
                }
                const length = action.data.length + 4;
                if (
                    length > 65535
                    || action.data.length > network.max_nsdu_size
                    || socket.writableLength + length > MAX_OUTBOUND_QUEUE_BYTES
                ) {
                    closing = true;
                    socket.destroy();
                    return;
                }
                // The socket retains the backing allocation, not merely the
                // view counted by writableLength.
                let payload: Uint8Array = action.data;
                if (payload.buffer.byteLength > payload.length * 2) {
                    payload = Uint8Array.from(action.data);
                }
                const header = new Uint8Array([3, 0, length >>> 8, length & 0xff]);
                socket.cork();
                try {
                    const headerReady = socket.write(header);
                    const payloadReady = socket.write(payload);
                    if (!headerReady || !payloadReady) {
                        blocked = true;
                        socket.pause();
                        if (!drainTimer) {
                            drainTimer = setTimeout(() => {
                                drainTimer = undefined;
                                closing = true;
                                socket.destroy();
                            }, DRAIN_TIMEOUT_MS);
                        }
                    }
                } finally {
                    socket.uncork();
                }
                break;
            }
            case 'disconnectNetwork':
                closing = true;
                socket.end();
                break;
            case 'startTimer': {
                const handle = setTimeout(() => {
                    timers.delete(action.id);
                    stack.timerExpired(action.id);
                }, action.delayMs);
                timers.set(action.id, handle);
                break;
            }
            case 'cancelTimer': {
                const handle = timers.get(action.id);
                if (handle) {
                    clearTimeout(handle);
                }
                timers.delete(action.id);
                break;
            }
        }
    };
    stack = create_sans_io_stack(handleAction, randomBytes, options);
    network.on('NSDU', (nsdu) => {
        if (!closing) {
            stack.receiveNSDU(nsdu);
        }
    });
    socket.on('data', (data: Buffer) => network.receiveData(data));
    socket.on('drain', () => {
        if (drainTimer) {
            clearTimeout(drainTimer);
        }
        drainTimer = undefined;
        blocked = false;
        if (readyToRead && !closing && !socket.destroyed) {
            socket.resume();
        }
    });
    socket.on('error', () => socket.destroy());
    socket.on('end', () => {
        closing = true;
        socket.end();
    });
    socket.on('timeout', () => {
        closing = true;
        socket.end();
    });
    socket.on('close', () => {
        closing = true;
        if (drainTimer) {
            clearTimeout(drainTimer);
        }
        stack.networkDisconnected();
        for (const timer of timers.values()) {
            clearTimeout(timer);
        }
        timers.clear();
    });

    return {
        stack: { ...stack, network },
        startReading(): void {
            readyToRead = true;
            if (!blocked && !closing && !socket.destroyed) {
                socket.resume();
            }
        },
    };
}
