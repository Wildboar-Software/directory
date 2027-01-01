import { Buffer } from "node:buffer";
import type { Socket } from "node:net";
import { TypedEmitter } from "tiny-typed-emitter";
import { ReassemblyBuffer } from './ReassemblyBuffer.js';

export const TPKT_VERSION: number = 3;
export const MAX_UINT32: number = Math.pow(2, 32);
export const TPKT_HEADER_LENGTH: number = 4;
export const MIN_TPKT_LENGTH: number = 7; // TPKT header plus a class-0 TPDU.
export const MAX_TPKT_LENGTH: number = 0xFFFF;
/** Maximum bytes waiting in the TCP writable queue by default. */
export const DEFAULT_MAX_OUTBOUND_QUEUE_SIZE: number = 16 * 1024 * 1024;

export interface NetworkLayerOutgoingEvents {
    NSDU: (tsdu: Buffer) => unknown;
}

export class NetworkLayerOutgoingEventEmitter extends TypedEmitter<NetworkLayerOutgoingEvents> {}

// ITU X.214, Section 11.
export enum ISOTransportPhase {
    establishment,
    data_transfer,
    release,
}

export class ITOTSocket extends NetworkLayerOutgoingEventEmitter {
    private _phase: ISOTransportPhase = ISOTransportPhase.establishment;
    public max_nsdu_size: number = MAX_UINT32;
    private framingFailed: boolean = false;

    public getPhase(): ISOTransportPhase {
        return this._phase;
    }

    /** Bytes of the one TPKT currently being received, including its header. */
    private readonly incomingPacket = new ReassemblyBuffer();

    constructor(
        readonly socket: Socket,
        readonly maxOutboundQueueSize: number = DEFAULT_MAX_OUTBOUND_QUEUE_SIZE,
    ) {
        super();
        if (!Number.isSafeInteger(maxOutboundQueueSize) || maxOutboundQueueSize < MIN_TPKT_LENGTH) {
            throw new RangeError('Maximum outbound queue size must be a safe integer of at least 7 bytes.');
        }
        socket.on('close', () => {
            this.incomingPacket.clear();
            this.framingFailed = true;
        });
    }

    public receiveData(data: Buffer): void {
        if (this.framingFailed) {
            return;
        }
        // Index of the next unconsumed byte in this TCP read, not in the
        // partially assembled TPKT retained across reads.
        let offset = 0;
        const nsdus: Buffer[] = [];
        while (offset < data.length) {
            // Read only the header first: its length bounds all further
            // buffering, even when a TCP read contains several packets.
            const headerBytesNeeded = TPKT_HEADER_LENGTH - this.incomingPacket.length;
            if (headerBytesNeeded > 0) {
                const end = Math.min(data.length, offset + headerBytesNeeded);
                this.incomingPacket.append(data.subarray(offset, end), TPKT_HEADER_LENGTH);
                offset = end;
            }
            if (this.incomingPacket.length < TPKT_HEADER_LENGTH) {
                break;
            }
            const header = this.incomingPacket.view();
            if (
                header[0] !== TPKT_VERSION ||
                header[1] !== 0
            ) {
                this.failFraming();
                return;
            }
            const length = header.readUint16BE(2);
            const nsdu_length = length - TPKT_HEADER_LENGTH;
            if (
                length < MIN_TPKT_LENGTH ||
                length > MAX_TPKT_LENGTH ||
                nsdu_length > this.max_nsdu_size
            ) {
                this.failFraming();
                return;
            }
            const bytesNeeded = length - this.incomingPacket.length;
            const end = Math.min(data.length, offset + bytesNeeded);
            this.incomingPacket.append(data.subarray(offset, end), length);
            offset = end;
            if (this.incomingPacket.length < length) {
                break;
            }
            nsdus.push(this.incomingPacket.take().subarray(TPKT_HEADER_LENGTH));
        }
        for (const nsdu of nsdus) {
            if (this.framingFailed) break;
            this.emit('NSDU', nsdu);
        }
    }

    private failFraming(): void {
        this.framingFailed = true;
        this.incomingPacket.clear();
        this.socket.end();
    }

    public writeNSDU(nsdu: Buffer): void {
        if (this.framingFailed || this.socket.destroyed) {
            return;
        }
        if (
            nsdu.length + TPKT_HEADER_LENGTH > MAX_TPKT_LENGTH ||
            nsdu.length > this.max_nsdu_size
        ) {
            throw new RangeError('NSDU exceeds the configured TPKT size limit.');
        }
        // The socket owns the only output queue. If it cannot accommodate the
        // entire frame, close this connection rather than queue partial frames
        // or allow a non-reading peer to grow the queue without bound.
        if (
            this.socket.writableLength + TPKT_HEADER_LENGTH + nsdu.length
            > this.maxOutboundQueueSize
        ) {
            this.framingFailed = true;
            this.incomingPacket.clear();
            this.socket.destroy();
            return;
        }
        // A queued view retains its entire backing allocation, but
        // writableLength counts only the view. Copy disproportionately small
        // views so the queue limit also bounds the memory they retain; normal
        // TPDUs can be written without another copy.
        let payload = nsdu;
        if (nsdu.buffer.byteLength > nsdu.length * 2) {
            payload = Buffer.allocUnsafeSlow(nsdu.length);
            nsdu.copy(payload);
        }
        const header = Buffer.from([TPKT_VERSION, 0, 0, 0]);
        header.writeUint16BE(TPKT_HEADER_LENGTH + payload.length, 2);
        this.socket.cork();
        try {
            this.socket.write(header);
            this.socket.write(payload);
        } finally {
            this.socket.uncork();
        }
    }
}
