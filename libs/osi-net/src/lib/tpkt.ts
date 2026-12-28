import { Buffer } from "node:buffer";
import type { Socket } from "node:net";
import { TypedEmitter } from "tiny-typed-emitter";

export const TPKT_VERSION: number = 3;
export const MAX_UINT32: number = Math.pow(2, 32);
export const TPKT_HEADER_LENGTH: number = 4;
export const MIN_TPKT_LENGTH: number = 7; // TPKT header plus a class-0 TPDU.
export const MAX_TPKT_LENGTH: number = 0xFFFF;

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

    private buffer: Buffer = Buffer.alloc(0);

    constructor(readonly socket: Socket) {
        super();
    }

    public receiveData(data: Buffer): void {
        if (this.framingFailed) {
            return;
        }
        this.buffer = Buffer.concat([this.buffer, data]);
        let i = 0;
        const nsdus: Buffer[] = [];
        while (i < this.buffer.length) {
            if (this.buffer.length < i + TPKT_HEADER_LENGTH) {
                break;
            }
            if (
                this.buffer[i] !== TPKT_VERSION ||
                this.buffer[i + 1] !== 0
            ) {
                this.failFraming();
                return;
            }
            const length = this.buffer.readUint16BE(i + 2);
            const nsdu_length = length - TPKT_HEADER_LENGTH;
            if (
                length < MIN_TPKT_LENGTH ||
                length > MAX_TPKT_LENGTH ||
                nsdu_length > this.max_nsdu_size
            ) {
                this.failFraming();
                return;
            }
            if (this.buffer.length < i + length) {
                break;
            }
            const nsdu = this.buffer.subarray(
                i + TPKT_HEADER_LENGTH,
                i + length
            );
            nsdus.push(nsdu);
            i += length;
        }
        this.buffer = this.buffer.subarray(i);
        nsdus.forEach((nsdu) => this.emit('NSDU', nsdu));
    }

    private failFraming(): void {
        this.framingFailed = true;
        this.buffer = Buffer.alloc(0);
        this.socket.end();
    }

    public writeNSDU(nsdu: Buffer): void {
        if (
            nsdu.length + TPKT_HEADER_LENGTH > MAX_TPKT_LENGTH ||
            nsdu.length > this.max_nsdu_size
        ) {
            throw new RangeError('NSDU exceeds the configured TPKT size limit.');
        }
        const tpkt_header = Buffer.from([TPKT_VERSION, 0, 0, 0]);
        tpkt_header.writeUint16BE(nsdu.length + TPKT_HEADER_LENGTH, 2);
        this.socket.cork();
        this.socket.write(tpkt_header);
        this.socket.write(nsdu);
        this.socket.uncork();
    }
}
