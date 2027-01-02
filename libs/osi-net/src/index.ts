import type { OCTET_STRING, SET_OF } from "@wildboar/asn1";
import {
    AARQ_apdu,
} from "@wildboar/acse";

export * from "./lib/itot.js";
export * from "./lib/sans-io.js";
export * from "./lib/socket-itot.js";
export type { SessionTimers } from "./lib/SessionTimers.js";
export { get_acse_ber_context } from "./lib/presentation.js";
export * from "./lib/acse.js";
export * from "./lib/presentation.js";
export type { SessionServiceConnectionState } from "./lib/session.js";
export type { TransportConnection } from "./lib/transport.js";
export { ITOTSocket } from "./lib/tpkt.js";

export
interface PresentationAddress {
    pSelector?: OCTET_STRING;
    sSelector?: OCTET_STRING;
    tSelector?: OCTET_STRING;
    nAddresses?: SET_OF<OCTET_STRING>;
}

export
interface OSINetworkingOptions {
    remoteAddress?: PresentationAddress;
    localAddress?: PresentationAddress;
    sessionCaller?: boolean;
    transportCaller?: boolean;
    max_nsdu_size?: number;
    max_tsdu_size?: number;
    max_tpdu_size?: number;
    max_ssdu_size?: number;
    /**
     * Maximum bytes queued for TCP output, including TPKT headers.
     * Exceeding this limit destroys the connection. Defaults to 16 MiB.
     */
    max_outbound_queue_size?: number;
    abort_timeout_ms?: number;
    max_presentation_contexts?: number;
    /**
     * Optional synchronous admission/authentication check for every incoming
     * AARQ that uses only supported ACSE functional units. Return true to
     * deliver it as A-ASSOCIATE indication; false or a thrown error rejects
     * the request. The callback can inspect the AARQ authentication mechanism
     * and value. Outgoing associations are not passed to this callback.
     */
    acse_authenticate?: (aarq: AARQ_apdu) => boolean,
}

export
interface WithOSINetworkingOptions {
    options?: OSINetworkingOptions;
}
