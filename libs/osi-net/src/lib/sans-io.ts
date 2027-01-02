import { Buffer } from 'node:buffer';
import type { OSINetworkingOptions } from '../index.js';
import {
    create_osi_protocol_stack,
    disconnect_osi_network,
    receive_osi_nsdu,
    type OSIProtocolStack,
} from './itot.js';

/** Effects the application must perform for an already-connected network service. */
export type OSIAction =
    | { type: 'sendNSDU'; data: Buffer }
    | { type: 'disconnectNetwork' }
    | { type: 'startTimer'; id: number; delayMs: number }
    | { type: 'cancelTimer'; id: number };

export interface SansIOStack extends OSIProtocolStack {
    /** Supply one complete NSDU, without a TPKT header. */
    receiveNSDU(data: Buffer): void;
    /** Notify the protocol machines that the network connection has closed. */
    networkDisconnected(): void;
    /** Deliver an expired timer. Returns false for a cancelled or stale ID. */
    timerExpired(id: number): boolean;
}

/**
 * Create the OSI protocol machines without a socket or running timers.
 *
 * `onAction` is called synchronously, in protocol order. The caller owns all
 * I/O and scheduling; it must defer timer expirations and inbound events until
 * the current dispatch returns. The supplied network connection must already
 * be established. Presentation and ACSE indications remain available through
 * their existing outgoing event emitters.
 *
 * Outbound segmentation currently produces actions synchronously. A caller
 * that cannot accept them immediately must bound its own queue; this API does
 * not itself provide pull-based backpressure.
 */
export function create_sans_io_stack(
    onAction: (action: OSIAction) => void,
    randomBytes: (size: number) => Buffer,
    options?: OSINetworkingOptions,
): SansIOStack {
    let nextTimerId = 1;
    let connected = true;
    const timers = new Map<number, () => void>();
    const core = create_osi_protocol_stack({
        network: {
            available: () => connected,
            open: () => connected,
            openInProgress: () => false,
            transportConnectionsServed: () => 1,
            max_nsdu_size: () => options?.max_nsdu_size ?? 65531,
            write_nsdu: (data) => onAction({ type: 'sendNSDU', data }),
        },
        disconnectNetwork: () => onAction({ type: 'disconnectNetwork' }),
        timers: {
            start: (callback, delayMs) => {
                const id = nextTimerId++;
                timers.set(id, callback);
                onAction({ type: 'startTimer', id, delayMs });
                return id;
            },
            cancel: (handle) => {
                const id = handle as number;
                if (timers.delete(id)) {
                    onAction({ type: 'cancelTimer', id });
                }
            },
        },
        randomBytes,
        randomContextIdentifier: () => 5000 + (randomBytes(2).readUInt16BE() % 247),
    }, options);

    return {
        ...core,
        receiveNSDU: (data) => {
            if (connected) {
                receive_osi_nsdu(core, data);
            }
        },
        networkDisconnected: () => {
            if (!connected) {
                return;
            }
            connected = false;
            disconnect_osi_network(core);
            for (const id of timers.keys()) {
                timers.delete(id);
                onAction({ type: 'cancelTimer', id });
            }
        },
        timerExpired: (id) => {
            const callback = timers.get(id);
            if (!callback) {
                return false;
            }
            timers.delete(id);
            callback();
            return true;
        },
    };
}
