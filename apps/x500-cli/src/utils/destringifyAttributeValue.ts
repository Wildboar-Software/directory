import { Buffer } from "node:buffer";
import type { Context } from "../types.js";
import { normalizeAttributeDescription } from "@wildboar/ldap";
import { getLDAPSyntax } from "./getLDAPSyntax.js";
import getLDAPSyntaxDecoderOptions from "./getLDAPSyntaxDecoderOptions.js";
import { LDAPString } from "@wildboar/ldap";
import { ASN1Element, OBJECT_IDENTIFIER, ObjectIdentifier, BERElement } from "@wildboar/asn1";

export
function destringifyAttributeValue (ctx: Context, type: LDAPString | OBJECT_IDENTIFIER, value: string): ASN1Element | undefined {
    if (value[0] === '#') {
        const bytes = Buffer.from(value.substring(1), "hex");
        const el = new BERElement();
        if (el.fromBytes(bytes, true) !== bytes.length) {
            return undefined; // Trailing data after the value.
        }
        return el;
    }
    const type_id: OBJECT_IDENTIFIER | undefined = (type instanceof ObjectIdentifier)
        ? type
        : (() => ctx.attributes.get(normalizeAttributeDescription(type))?.id)();
    if (!type_id) {
        return undefined;
    }
    const ldapSyntax = getLDAPSyntax(ctx, type_id);
    if (!ldapSyntax?.decoder) {
        return undefined;
    }
    return ldapSyntax.decoder({ oid: type_id }, value, getLDAPSyntaxDecoderOptions(ctx));
}

export default destringifyAttributeValue;
