import { describe, expect, it } from "vitest";
import { ObjectIdentifier } from "@wildboar/asn1";
import type { AttributeInfo, Context } from "../types.js";
import { destringifyAttributeValue } from "./destringifyAttributeValue.js";
import { destringifyDN } from "./destringifyDN.js";
import { loadLDAPSyntaxes } from "./loadLDAPSyntaxes.js";
import { stringifyDN } from "./stringifyDN.js";
import { directoryString } from "@wildboar/x500/SelectedAttributeTypes";

const cn = ObjectIdentifier.fromString("2.5.4.3");
const ou = ObjectIdentifier.fromString("2.5.4.11");
const custom = ObjectIdentifier.fromString("1.2.3.4");
const attributes = new Map<string, AttributeInfo>();
for (const [name, id] of [[ "cn", cn ], [ "ou", ou ], [ "custom", custom ]] as const) {
    const info = { id, ldapNames: [name], ldapSyntax: directoryString["&id"] };
    attributes.set(name, info);
    attributes.set(id.toString(), info);
}
const ctx = { attributes, ldapSyntaxes: new Map() } as Context;
loadLDAPSyntaxes(ctx);

describe("CLI DN conversion", () => {
    it("preserves input RDN order, multivalued RDNs, and escaped values", () => {
        const text = "ou=People,cn=Doe\\, Jane+custom=\\#example\\+tag";
        const dn = destringifyDN(ctx, text);
        expect(dn.map((rdn) => rdn.map(({ type_ }) => type_.toString()))).toEqual([
            [ou.toString()],
            [cn.toString(), custom.toString()],
        ]);
        expect(dn[1][0].value.utf8String).toBe("Doe, Jane");
        expect(dn[1][1].value.utf8String).toBe("#example+tag");
        expect(stringifyDN(ctx, dn)).toBe(text);
    });

    it("round-trips an unknown numeric attribute as BER", () => {
        const text = "1.2.3.5=#0401ab";
        expect(stringifyDN(ctx, destringifyDN(ctx, text))).toBe(text);
    });

    it("decodes a standalone attribute using the LDAP syntax", () => {
        expect(destringifyAttributeValue(ctx, custom, "Example")?.utf8String).toBe("Example");
    });
});
