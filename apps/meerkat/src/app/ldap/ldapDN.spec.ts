import { ObjectIdentifier } from "@wildboar/asn1";
import { syntaxDecoders, syntaxEncoders } from "@wildboar/ldap";
import type { Context } from "../types/index.js";
import stringifyDN from "../x500/stringifyDN.js";
import decodeLDAPDN from "./decodeLDAPDN.js";
import encodeLDAPDN from "./encodeLDAPDN.js";

const cn = ObjectIdentifier.fromString("2.5.4.3");
const ou = ObjectIdentifier.fromString("2.5.4.11");
const raw = ObjectIdentifier.fromString("1.2.3.4");
const directoryString = ObjectIdentifier.fromString("1.3.6.1.4.1.1466.115.121.1.15");
const commonName = { id: cn, ldapSyntax: directoryString, ldapNames: ["commonName", "cn"] };
const unitName = { id: ou, ldapSyntax: directoryString, ldapNames: ["ou"] };
const ctx = {
    attributeTypes: new Map<string, {
        id: ObjectIdentifier;
        ldapSyntax?: ObjectIdentifier;
        ldapNames?: string[];
    }>([
        ["cn", commonName],
        ["commonname", commonName],
        [cn.toString(), commonName],
        ["ou", unitName],
        [ou.toString(), unitName],
        [raw.toString(), { id: raw }],
    ]),
    ldapSyntaxes: new Map([[directoryString.toString(), {
        decoder: syntaxDecoders.directoryString,
        encoder: syntaxEncoders.directoryString,
    }]]),
} as unknown as Context;

describe("LDAP distinguished name codecs", () => {
    it("round-trips an escaped, multivalued DN while preserving X.500 RDN order", () => {
        const ldap = "cn=Smith\\, Alice+ou=People,ou=Example";
        const dn = decodeLDAPDN(ctx, ldap);
        expect(dn.map((rdn) => rdn.map((atav) => atav.value.utf8String))).toEqual([
            ["Example"],
            ["Smith, Alice", "People"],
        ]);
        expect(Buffer.from(encodeLDAPDN(ctx, dn)).toString("utf8")).toBe(ldap);
        expect(stringifyDN(ctx, dn)).toBe("ou=Example,commonName=Smith\\, Alice+ou=People");
    });

    it("preserves BER values for registered attributes without an LDAP syntax", () => {
        const ldap = "1.2.3.4=#0402abcd";
        const dn = decodeLDAPDN(ctx, ldap);
        expect(dn[0][0].value.octetString).toEqual(Uint8Array.of(0xab, 0xcd));
        expect(Buffer.from(encodeLDAPDN(ctx, dn)).toString("utf8")).toBe(ldap);
        expect(() => decodeLDAPDN(ctx, "1.2.3.4=#0402abcd00")).toThrow();
    });

    it("keeps the LDAP root DN empty", () => {
        expect(decodeLDAPDN(ctx, "")).toEqual([]);
        expect(encodeLDAPDN(ctx, []).length).toBe(0);
    });
});
