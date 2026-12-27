import { Buffer } from "node:buffer";
import { escapeDistinguishedValue, type StringifyAttributeTypeAndValue } from "@wildboar/dn";
import type { Context } from "../types/index.js";
import { getLDAPSyntax } from "../x500/getLDAPSyntax.js";

export default function getLDAPATAVStringifier (
    ctx: Context,
    preferShortestName = false,
): StringifyAttributeTypeAndValue {
    return (atav, escape) => {
        const oid = atav.type_.toString();
        const names = ctx.attributeTypes.get(oid)?.ldapNames ?? [];
        const type = (preferShortestName ? [...names].sort((a, b) => a.length - b.length)[0] : names[0]) ?? oid;
        const encoder = getLDAPSyntax(ctx, atav.type_)?.encoder;
        if (!encoder) {
            return `${type}=#${Buffer.from(atav.value.toBytes()).toString("hex")}`;
        }
        const value = Buffer.from(encoder({ oid: atav.type_ }, atav.value)).toString("utf8");
        return `${type}=${escape ? escapeDistinguishedValue(value) : value}`;
    };
}
