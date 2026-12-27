import { Buffer } from "node:buffer";
import type { Context } from "../types/index.js";
import { asDITDescending, rdnSequenceToString, toDITAscending, type RDNSequence } from "@wildboar/dn";
import getLDAPATAVStringifier from "./getLDAPATAVStringifier.js";

/**
 * @summary Encode an X.500 directory name as an LDAP string
 * @description
 *
 * Encodes an X.500 distinguished name as an LDAP string as defined in IETF RFC
 * 4514.
 *
 * @see https://datatracker.ietf.org/doc/html/rfc4514
 *
 * @param ctx The context object
 * @param dn An X.500 distinguished name
 * @returns An distinguished name encoded as an LDAP string
 *
 * @function
 */
export
function encodeLDAPDN (ctx: Context, dn: RDNSequence): Uint8Array {
    return Buffer.from(rdnSequenceToString(
        toDITAscending(asDITDescending(dn)),
        getLDAPATAVStringifier(ctx, true),
    ));
}

export default encodeLDAPDN;
