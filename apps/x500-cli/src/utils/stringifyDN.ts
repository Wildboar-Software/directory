import { Buffer } from "node:buffer";
import type { Context } from "../types.js";
import { escapeDistinguishedValue, rdnSequenceToString } from "@wildboar/dn";
import type {
    DistinguishedName,
} from "@wildboar/x500/InformationFramework";
import { getLDAPSyntax } from "../getLDAPSyntax.js";

export
function stringifyDN (
    ctx: Context,
    dn: DistinguishedName,
): string {
    return rdnSequenceToString(dn, ({ type_, value }, escape) => {
        const oid = type_.toString();
        const name = ctx.attributes.get(oid)?.ldapNames?.[0] ?? oid;
        const encoder = getLDAPSyntax(ctx, type_)?.encoder;
        if (!encoder) {
            return `${name}=#${Buffer.from(value.toBytes()).toString("hex")}`;
        }
        const encoded = Buffer.from(encoder({ oid: type_ }, value)).toString("utf-8");
        return `${name}=${escape ? escapeDistinguishedValue(encoded) : encoded}`;
    });
}

export default stringifyDN;
