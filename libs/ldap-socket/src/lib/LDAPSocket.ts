import { Buffer } from "node:buffer";
import * as net from "node:net";
import * as tls from "node:tls";
import { BER } from "@wildboar/asn1/functional";
import { BERElement, ObjectIdentifier } from "@wildboar/asn1";
import {
    LDAPMessage,
    _decode_LDAPMessage,
    _encode_LDAPMessage,
} from "@wildboar/ldap";
import { EventEmitter } from "node:events";
import type LDAPSocketOptions from "./LDAPSocketOptions.js";
import { decodeLDAPOID } from "@wildboar/ldap";
import { encodeLDAPOID } from "@wildboar/ldap";
import { extensions } from "@wildboar/ldap";
import {
    ExtendedResponse,
} from "@wildboar/ldap";
import {
    LDAPResult_resultCode_success,
} from "@wildboar/ldap";

/**
 * @summary An LDAP Socket
 * @description
 *
 * A Lightweight Directory Access Protocol (LDAP) socket.
 *
 * @class
 * @augments EventEmitter
 */
export
class LDAPSocket extends EventEmitter {

    /** The underlying TCP or TLS socket */
    public socket!: net.Socket | tls.TLSSocket;

    /** The internal buffer of bytes received over the transport socket */
    private buffer: Buffer = Buffer.alloc(0);

    /** The number of ASN.1-related encoding errors */
    private asn1Errors: number = 0;

    /**
     * @summary Switch over to using TLS to secure LDAP traffic
     * @description
     *
     * Switch over to using TLS to secure LDAP traffic
     *
     * @param socket The TLS socket with which to replace the underlying TCP socket
     *
     * @public
     * @function
     */
    public startTLS (socket: tls.TLSSocket): void {
        if (this.socket instanceof tls.TLSSocket) {
            throw new Error();
        }
        this.socket.removeAllListeners("data");
        this.socket = socket;
        this.buffer = Buffer.alloc(0);
    }

    /**
     * @summary Handle a chunk of bytes received from the underlying transport socket
     * @description
     *
     * Handles a chunk of bytes received from the underlying transport socket.
     *
     * @param data The received chunk of bytes from the underlying transport socket
     *
     * @private
     * @function
     */
    private handleData (data: Buffer): void {
        this.buffer = Buffer.concat([
            this.buffer,
            data,
        ]);
        while (this.buffer.length > 0) {
            const el = new BERElement();
            let bytesRead = 0;
            try {
                // Safe to zero-copy: this.buffer is only ever replaced or sliced, never mutated in place.
                bytesRead = el.fromBytes(this.buffer, true);
            } catch (e) {
                this.asn1Errors++;
                if (
                    this.options?.asn1ErrorBudget
                    && (this.asn1Errors > this.options.asn1ErrorBudget)
                ) {
                    this.socket.destroy();
                }
                return;
            }
            let message!: LDAPMessage;
            try {
                message = _decode_LDAPMessage(el);
            } catch (e) {
                this.emit("malformed", el);
                return;
            }
            this.emit("message", message);
            this.emit(message.messageID.toString(), message);
            this.buffer = this.buffer.slice(bytesRead);
            if (this.buffer.length === 0) {
                this.emit("drain");
            }
            if ("extendedReq" in message.protocolOp) {
                const req = message.protocolOp.extendedReq;
                const oid = decodeLDAPOID(req.requestName);
                if (!oid.isEqualTo(extensions.startTLS)) {
                    return;
                }
                if (this.socket instanceof tls.TLSSocket) {
                    throw new Error();
                }
                this.startTLS(new tls.TLSSocket(this.socket, this.options));
                const res = new LDAPMessage(
                    message.messageID,
                    {
                        extendedResp: new ExtendedResponse(
                            LDAPResult_resultCode_success,
                            Buffer.alloc(0),
                            // No diagnostic text to avoid any information disclosure.
                            Buffer.alloc(0),
                            undefined,
                            encodeLDAPOID(ObjectIdentifier.fromParts([ 1, 3, 6, 1, 4, 1, 1466, 20037 ])),
                            undefined,
                        ),
                    },
                    undefined,
                );
                this.socket.write(_encode_LDAPMessage(res, BER).toBytes());
            }
        }
    }

    /**
     * @summary Write an LDAP message to the LDAP socket
     * @description
     *
     * Writes an LDAP message to the LDAP socket
     *
     * @param message The LDAP message to be sent over the LDAP socket
     * @returns The number of bytes written
     *
     * @public
     * @function
     */
    public writeMessage (message: LDAPMessage): number {
        const bytes = _encode_LDAPMessage(message, BER).toBytes();
        this.socket.write(bytes);
        return bytes.length;
    }

    /**
     * @summary Close the LDAP socket
     * @description
     *
     * Closes the LDAP socket
     *
     * @public
     * @function
     */
    public close (): void {
        this.socket.destroy();
    }

    /**
     * @param socket The underlying transport socket
     * @param options Options
     */
    constructor (
        socket: net.Socket | tls.TLSSocket,
        readonly options?: LDAPSocketOptions,
    ) {
        super();
        this.socket = socket;
        this.socket.on("connect", () => this.emit("connect"));
        this.socket.on("close", () => this.emit("close"));
        this.socket.on("error", (e) => this.emit("error", e));
        this.socket.on("timeout", () => this.emit("timeout"));
        this.socket.on("data", (data: Buffer): void => this.handleData(data));
    }

}

export default LDAPSocket;
