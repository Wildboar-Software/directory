import { ObjectIdentifier } from "@wildboar/asn1";
import { syntaxDecoders } from "@wildboar/ldap";
import type { Context } from "../types.js";
import destringifyAttributeValue from "./destringifyAttributeValue.js";
import destringifyDN from "./destringifyDN.js";

test("resolves LDAP OID descriptors in attribute and DN values", () => {
    const attributeID = ObjectIdentifier.fromString("1.2.3.4");
    const syntaxID = ObjectIdentifier.fromString("1.3.6.1.4.1.1466.115.121.1.38");
    const objectClassID = ObjectIdentifier.fromString("1.2.3.5");
    const attribute = { id: attributeID, ldapSyntax: syntaxID };
    const ctx = {
        attributes: new Map([["testattribute", attribute], [attributeID.toString(), attribute]]),
        objectClasses: new Map([[objectClassID.toString(), { id: objectClassID, name: "testClass" }]]),
        ldapSyntaxes: new Map([[syntaxID.toString(), { id: syntaxID, decoder: syntaxDecoders.oid }]]),
    } as Context;

    const value = destringifyAttributeValue(ctx, attributeID, "TestClass");
    expect(value?.objectIdentifier.toString()).toBe(objectClassID.toString());

    const [[atav]] = destringifyDN(ctx, "testAttribute=TestClass");
    expect(atav.value.objectIdentifier.toString()).toBe(objectClassID.toString());
});
