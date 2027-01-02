import { randomBytes } from 'node:crypto';
import type { Socket } from 'node:net';
import { createSocketITOTConnection, type OSINetworkingOptions } from '@wildboar/osi-net';

/** Meerkat uses the shared TCP adapter for the sans-I/O OSI machines. */
export function createMeerkatITOTStack(socket: Socket, options?: OSINetworkingOptions) {
    return createSocketITOTConnection(socket, randomBytes, options);
}
