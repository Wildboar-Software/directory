import { Buffer } from "node:buffer";
import type { Context } from "../types.js";
import {
    atavFromStringX520,
    AttributeTypeAndValue,
    ParsedAttributeTypeAndValue,
    rdnSequenceFromStringX520,
} from "@wildboar/dn";
import type {
    DistinguishedName,
} from "@wildboar/x500/InformationFramework";
import { normalizeAttributeDescription } from "@wildboar/ldap";
import { getLDAPSyntax } from "../getLDAPSyntax.js";
import getLDAPSyntaxDecoderOptions from "./getLDAPSyntaxDecoderOptions.js";

export
function destringifyDN (
    ctx: Context,
    dn: string,
): DistinguishedName {
    const decoderOptions = getLDAPSyntaxDecoderOptions(ctx);
    return rdnSequenceFromStringX520(dn, ({ type, value, isHexstring }) => {
        const desc = normalizeAttributeDescription(Buffer.from(type.trim().toLowerCase()));
        const attrSpec = ctx.attributes.get(desc);
        if (isHexstring && (attrSpec || /^[0-9.]+$/.test(desc))) {
            return atavFromStringX520(
                new ParsedAttributeTypeAndValue(attrSpec?.id.toString() ?? desc, value, true),
            );
        }
        const decoder = attrSpec && getLDAPSyntax(ctx, attrSpec.id)?.decoder;
        if (!attrSpec || !decoder) {
            throw new SyntaxError(`No LDAP decoder for DN attribute type: ${type}`);
        }
        return new AttributeTypeAndValue(attrSpec.id, decoder({ oid: attrSpec.id }, value, decoderOptions));
    });
}

export default destringifyDN;
