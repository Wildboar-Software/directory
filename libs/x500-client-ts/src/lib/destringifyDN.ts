import { Buffer } from "node:buffer";
import { ObjectIdentifier, type ASN1Element, type OBJECT_IDENTIFIER } from "@wildboar/asn1";
import {
    atavFromStringX520,
    AttributeTypeAndValue,
    ParsedAttributeTypeAndValue,
    rdnSequenceFromStringX520,
    type DistinguishedName,
} from "@wildboar/dn";
import { normalizeAttributeDescription } from "@wildboar/ldap";

export function destringifyDN (
    dn: string,
    nameToOID: (name: string) => OBJECT_IDENTIFIER | undefined | null,
    valueParser: (str: string) => ASN1Element,
): DistinguishedName {
    return rdnSequenceFromStringX520(dn, ({ type, value, isHexstring }) => {
        const desc = normalizeAttributeDescription(Buffer.from(type.trim().toLowerCase()));
        const oid = desc.includes(".")
            ? ObjectIdentifier.fromStringWithBigArcs(desc)
            : nameToOID(desc);
        if (!oid) {
            throw new SyntaxError(`Unrecognized DN attribute type: ${type}`);
        }
        return isHexstring
            ? atavFromStringX520(new ParsedAttributeTypeAndValue(oid.toString(), value, true))
            : new AttributeTypeAndValue(oid, valueParser(value));
    });
}
