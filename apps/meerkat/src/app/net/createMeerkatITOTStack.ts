import { randomBytes } from 'node:crypto';
import type { Socket } from 'node:net';
import {
    create_sans_io_stack,
    ITOTSocket,
    type ISOTransportOverTCPStack,
    type OSIAction,
    type OSINetworkingOptions,
    type SansIOStack,
} from '@wildboar/osi-net';

/** Bound how long a non-reading peer can keep inbound reads paused. */
const DRAIN_TIMEOUT_MS = 30_000;
// TODO: Make the outbound queue limit configurable.
const MAX_OUTBOUND_QUEUE_BYTES = 64 * 1024 * 1024;

/** Meerkat's TCP adapter around the sans-I/O OSI protocol machines. */
export interface MeerkatITOTConnection {
    stack: SansIOStack & ISOTransportOverTCPStack;
    /** Begin reading after application listeners are attached, unless output is blocked. */
    startReading(): void;
}

/**
 * Connect protocol actions to a TCP socket.
 *
 * `write()` returning false means the complete frame was accepted, but
 * producers should stop sending. Pause reads until `drain` to reduce new
 * requests. The protocol core currently emits a whole segmented message
 * synchronously, and existing operations may still finish while paused, so
 * also bound the socket queue and close on overflow. No second output queue
 * is maintained here.
 */
export function createMeerkatITOTStack(
    socket: Socket,
    options?: OSINetworkingOptions,
): MeerkatITOTConnection {
    const maxQueue = MAX_OUTBOUND_QUEUE_BYTES;
    const network = new ITOTSocket(socket, maxQueue);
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
                    || socket.writableLength + length > maxQueue
                ) {
                    closing = true;
                    socket.destroy();
                    return;
                }
                // A small view can otherwise retain an arbitrarily large
                // allocation that writableLength does not account for.
                let payload = action.data;
                if (payload.buffer.byteLength > payload.length * 2) {
                    payload = Buffer.allocUnsafeSlow(action.data.length);
                    action.data.copy(payload);
                }
                const header = Buffer.from([3, 0, 0, 0]);
                header.writeUInt16BE(length, 2);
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
                if (handle) clearTimeout(handle);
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
        drainTimer = undefined;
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
