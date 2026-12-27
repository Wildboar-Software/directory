import { Buffer } from "node:buffer";
import { ObjectIdentifier } from "@wildboar/asn1";
import { AddRequest, AttributeValueAssertion, CompareRequest, LDAPMessage, PartialAttribute } from "@wildboar/ldap";
import { _decode_AddEntryArgument, _decode_CompareArgument } from "@wildboar/x500/DirectoryAbstractService";
import { octetString, oid } from "@wildboar/x500/SelectedAttributeTypes";
import ldapRequestToDAPRequest from "../distributed/ldapRequestToDAPRequest.js";
import loadLDAPSyntaxes from "../init/loadLDAPSyntaxes.js";
import type { ClientAssociation, Context } from "../types/index.js";
import getAttributeFromPartialAttribute from "./getAttributeFromPartialAttribute.js";
import getPartialAttributeFromAttribute from "./getPartialAttributeFromAttribute.js";
import getPartialAttributesFromEntryInformation from "./getPartialAttributesFromEntryInformation.js";

const attributeID = ObjectIdentifier.fromString("1.2.3.4");
const matchingRuleID = ObjectIdentifier.fromString("1.2.3.5");
const personID = ObjectIdentifier.fromString("2.5.6.6");

function setup (): Context {
    const attribute = {
        id: attributeID,
        ldapNames: ["testOctets"],
        ldapSyntax: octetString["&id"],
        equalityMatchingRule: matchingRuleID,
    };
    const ctx = {
        attributeTypes: new Map([["testoctets", attribute], [attributeID.toString(), attribute]]),
        equalityMatchingRules: new Map([[matchingRuleID.toString(), { ldapAssertionSyntax: oid["&id"] }]]),
        ldapSyntaxes: new Map(),
        ldapSyntaxToASN1Syntax: new Map(),
        duplicatedLDAPNames: new Set(),
        nameToObjectIdentifier: new Map([["person", personID]]),
        objectIdentifierToName: new Map([[personID.toString(), "person"]]),
        usedInvokeIDs: new Set(),
        config: { maxUsedInvokeIDs: 50 },
    } as unknown as Context;
    loadLDAPSyntaxes(ctx);
    return ctx;
}

describe("LDAP 4 syntax codecs", () => {
    test("pass descriptor metadata without changing octets", () => {
        const ctx = setup();
        const syntax = ctx.ldapSyntaxes.get(octetString["&id"].toString())!;
        const decoder = vi.fn(syntax.decoder!);
        const encoder = vi.fn(syntax.encoder!);
        syntax.decoder = decoder;
        syntax.encoder = encoder;
        const bytes = Buffer.from([0x00, 0x80, 0xff]);
        const attr = new PartialAttribute(Buffer.from("TestOctets;BINARY"), [bytes]);

        const dapAttr = getAttributeFromPartialAttribute(ctx, attr)!;
        expect(decoder).toHaveBeenCalledWith(
            { oid: attributeID, descriptor: "TestOctets", options: ["binary"] },
            bytes,
        );
        expect(Buffer.from(dapAttr.values[0].octetString)).toEqual(bytes);

        const ldapAttr = getPartialAttributeFromAttribute(ctx, dapAttr)!;
        expect(encoder).toHaveBeenCalledWith(
            { oid: attributeID, descriptor: "testOctets" },
            dapAttr.values[0],
        );
        expect(Buffer.from(ldapAttr.vals[0])).toEqual(bytes);
    });

    test("converts LDAP add values with options to X.500 and emits the same options on read", () => {
        const ctx = setup();
        const syntax = ctx.ldapSyntaxes.get(octetString["&id"].toString())!;
        const decoder = vi.fn(syntax.decoder!);
        const encoder = vi.fn(syntax.encoder!);
        syntax.decoder = decoder;
        syntax.encoder = encoder;
        const bytes = Buffer.from([0x00, 0x80, 0xff]);
        const req = new LDAPMessage(1, {
            addRequest: new AddRequest(Buffer.alloc(0), [
                new PartialAttribute(Buffer.from("TestOctets;LANG-en;BINARY"), [bytes]),
            ]),
        });

        const dapReq = ldapRequestToDAPRequest(ctx, {} as ClientAssociation, req)!;
        expect(decoder).toHaveBeenCalledWith(
            { oid: attributeID, descriptor: "TestOctets", options: ["lang-en", "binary"] },
            bytes,
        );
        const dapArg = _decode_AddEntryArgument(dapReq.argument);
        expect(dapArg).toHaveProperty("unsigned");
        if (!("unsigned" in dapArg)) {
            throw new Error("Expected an unsigned add");
        }
        const ldapAttrs = getPartialAttributesFromEntryInformation(ctx, [{ attribute: dapArg.unsigned.entry[0] }]);
        const optioned = ldapAttrs.find((attr) => attr.vals.length > 0)!;
        expect(encoder).toHaveBeenCalledWith(
            { oid: attributeID, descriptor: "testOctets", options: ["binary", "lang-en"] },
            expect.anything(),
        );
        expect(Buffer.from(optioned.type_).toString()).toBe("testOctets;binary;lang-en");
        expect(Buffer.from(optioned.vals[0])).toEqual(bytes);
    });

    test("passes the attribute description to the matching rule's assertion decoder", () => {
        const ctx = setup();
        const syntax = ctx.ldapSyntaxes.get(oid["&id"].toString())!;
        const decoder = vi.fn(syntax.decoder!);
        syntax.decoder = decoder;
        const assertion = Buffer.from("Person");
        const req = new LDAPMessage(1, {
            compareRequest: new CompareRequest(
                Buffer.alloc(0),
                new AttributeValueAssertion(Buffer.from("TestOctets;LANG-en"), assertion),
            ),
        });

        const dapReq = ldapRequestToDAPRequest(ctx, {} as ClientAssociation, req)!;
        expect(decoder).toHaveBeenCalledWith(
            { oid: attributeID, descriptor: "TestOctets", options: ["lang-en"] },
            assertion,
        );
        const dapArg = _decode_CompareArgument(dapReq.argument);
        expect(dapArg).toHaveProperty("unsigned");
        if (!("unsigned" in dapArg)) {
            throw new Error("Expected an unsigned compare");
        }
        expect(dapArg.unsigned.purported.assertion.objectIdentifier.isEqualTo(personID)).toBe(true);
    });

    test("resolves named OID values and supports numeric OID values without a name", () => {
        const ctx = setup();
        const syntax = ctx.ldapSyntaxes.get(oid["&id"].toString())!;
        const desc = { descriptor: "objectClass" };
        const named = syntax.decoder!(desc, "Person");
        const numeric = syntax.decoder!(desc, Buffer.from(attributeID.toString()));

        expect(named.objectIdentifier.isEqualTo(personID)).toBe(true);
        expect(numeric.objectIdentifier.isEqualTo(attributeID)).toBe(true);
        expect(Buffer.from(syntax.encoder!(desc, named)).toString()).toBe("person");
        expect(Buffer.from(syntax.encoder!(desc, numeric)).toString()).toBe(attributeID.toString());
        expect(() => syntax.decoder!(desc, "Person;binary")).toThrow("Invalid LDAP OID descriptor");
    });
});
