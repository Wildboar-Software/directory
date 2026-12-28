import { Buffer } from "node:buffer";
import type { AttributeInfo, Context } from "../types/index.js";
import {
    getObjectClassesDecoder,
    getUIIFormDecoder,
    epcForm,
} from "./syntaxDecoders.js";
import { ObjectIdentifier } from "@wildboar/asn1";
import { PartialAttribute, syntaxDecoders, syntaxEncoders } from "@wildboar/ldap";
import loadLDAPSyntaxes from "../init/loadLDAPSyntaxes.js";
import getAttributeFromPartialAttribute from "./getAttributeFromPartialAttribute.js";
import getLDAPSyntaxDecoderOptions from "./getLDAPSyntaxDecoderOptions.js";
import {
    ObjectClassDescription,
    _decode_ObjectClassDescription,
} from "@wildboar/x500/SchemaAdministration";
import {
    ObjectClassInformation,
} from "@wildboar/x500/SchemaAdministration";
import {
    ObjectClassKind_abstract,
    _decode_DistinguishedName,
    _decode_SubtreeSpecification,
} from "@wildboar/x500/InformationFramework";
import {
    countryString3c,
    countryString3n,
    directoryString,
    dn,
    dnsString,
    intEmailString,
    jidString,
    oid as oidSyntax,
    subtreeSpec,
    telephoneNr,
    utmCoords,
} from "@wildboar/x500/SelectedAttributeTypes";
import { bootParameterSyntax } from "@wildboar/parity-schema/src/lib/modules/NIS/bootParameterSyntax.oa.js";
import { nisNetgroupTripleSyntax } from "@wildboar/parity-schema/src/lib/modules/NIS/nisNetgroupTripleSyntax.oa.js";
import { null_ } from "@wildboar/parity-schema/src/lib/modules/RFC3687ComponentMatching/null.oa.js";
import { rdn } from "@wildboar/parity-schema/src/lib/modules/RFC3687ComponentMatching/rdn.oa.js";
import {
    _decode_EpcFormat,
} from "@wildboar/x500/SelectedAttributeTypes";
import {
    _decode_UiiFormat,
} from "@wildboar/x500/SelectedAttributeTypes";
import { strict as assert } from "node:assert";

const ctx: Context = {
    objectClasses: {
        get: (key: string) => {
            return {
                id: ObjectIdentifier.fromParts([ 2, 3, 4, 5 ]),
            };
        },
    },
    attributeTypes: {
        get: (key: string) => {
            return {
                id: ObjectIdentifier.fromParts([ 2, 4, 3, 10 ]),
            };
        },
    },
    nameToObjectIdentifier: {
        get: (key: string) => {
            if (key === "commonname") {
                return ObjectIdentifier.fromParts([ 2, 5, 4, 3 ]);
            }
        },
    }
} as Context;

const oc1 = "( 2.5.4.3 NAME 'person' DESC 'just a big boi' OBSOLETE SUP ( 1.2.3.4 $ top ) ABSTRACT )";
const oc1desc = new ObjectClassDescription(
    ObjectIdentifier.fromParts([ 2, 5, 4, 3 ]),
    [
        {
            uTF8String: "person",
        },
    ],
    {
        uTF8String: "just a big boi",
    },
    true,
    new ObjectClassInformation(
        [
            ObjectIdentifier.fromParts([ 1, 2, 3, 4 ]),
            ObjectIdentifier.fromParts([ 2, 3, 4, 5 ]),
        ],
        ObjectClassKind_abstract,
        undefined,
        undefined,
    ),
);

describe("getObjectClassesDecoder", () => {

    test.each([
        [ oc1, oc1desc ]
    ])("works on test $#", (oc, desc) => {
        const decoder = getObjectClassesDecoder(ctx);
        const value = decoder({ descriptor: "objectClasses" }, Buffer.from(oc, "utf-8"), getLDAPSyntaxDecoderOptions(ctx));
        const decoded = _decode_ObjectClassDescription(value);
        expect(decoded).toEqual(desc);
    });

});

describe("registered LDAP syntax codecs", () => {
    const attributeID = ObjectIdentifier.fromString("1.2.3.4");
    const objectClassID = ObjectIdentifier.fromString("1.2.3.5");
    const subtreeAttributeID = ObjectIdentifier.fromString("1.2.3.6");
    const oidAttributeID = ObjectIdentifier.fromString("1.2.3.7");
    const attr = {
        id: attributeID,
        ldapNames: ["testAttribute"],
        ldapSyntax: directoryString["&id"],
    } as AttributeInfo;
    const registry = {
        ldapSyntaxes: new Map(),
        ldapSyntaxToASN1Syntax: new Map(),
        nameToObjectIdentifier: new Map([["testclass", objectClassID]]),
        objectIdentifierToName: new Map(),
        attributeTypes: new Map([
            ["testAttribute", attr],
            ["testattribute", attr],
            [attributeID.toString(), attr],
            ["testsubtree", { id: subtreeAttributeID, ldapSyntax: subtreeSpec["&id"] }],
            [subtreeAttributeID.toString(), { id: subtreeAttributeID, ldapSyntax: subtreeSpec["&id"] }],
            ["testoid", { id: oidAttributeID, ldapSyntax: oidSyntax["&id"] }],
            [oidAttributeID.toString(), { id: oidAttributeID, ldapSyntax: oidSyntax["&id"] }],
        ]),
        objectClasses: new Map([[objectClassID.toString(), { id: objectClassID }]]),
    } as Context;
    loadLDAPSyntaxes(registry);
    const decoderOptions = getLDAPSyntaxDecoderOptions(registry);

    test.each([
        ["telephone number", telephoneNr, "+1 512 315 0280"],
        ["UTM coordinates", utmCoords, '{ zone "U31", easting "288484", northing "569363" }'],
        ["alphabetic country code", countryString3c, "USA"],
        ["numeric country code", countryString3n, "840"],
        ["DNS string", dnsString, "example.org"],
        ["international email address", intEmailString, "jane@example.org"],
        ["JID", jidString, "jane@example.org"],
        ["NIS boot parameter", bootParameterSyntax, "root=fileserver:/export/root"],
        ["NIS netgroup triple", nisNetgroupTripleSyntax, "(host01,,example.org)"],
        ["NULL", null_, "NULL"],
        ["relative distinguished name", rdn, "cn=Example"],
    ] as const)("round-trips %s through the registry", (_name, syntax, text) => {
        const oid = syntax["&id"];
        const { decoder, encoder } = registry.ldapSyntaxes.get(oid.toString())!;
        const value = decoder!({ oid }, Buffer.from(text), decoderOptions);
        const encoded = encoder!({ oid }, value);
        expect(Buffer.from(encoded).toString()).toBe(text);
        expect(decoder!({ oid }, encoded, decoderOptions).toBytes()).toEqual(value.toBytes());
    });

    test("uses the upstream DN codecs and preserves X.500 ordering", () => {
        const oid = dn["&id"];
        const { decoder, encoder } = registry.ldapSyntaxes.get(oid.toString())!;
        expect(decoder).toBe(syntaxDecoders.dn);
        expect(encoder).toBe(syntaxEncoders.dn);
        const text = `${attributeID}=#0c044c656166,o=Root`;
        const encodedDN = decoder!({ oid }, text, decoderOptions);
        const decodedDN = _decode_DistinguishedName(encodedDN);
        expect(decodedDN.map(([atav]) => atav.value.utf8String)).toEqual(["Root", "Leaf"]);
        expect(decodedDN[1][0].type_.toString()).toBe(attributeID.toString());
        expect(Buffer.from(encoder!({ oid }, encodedDN)).toString()).toBe(text);
    });

    test("round-trips an LDAP subtree with names, exclusions, and an object-class refinement", () => {
        const oid = subtreeSpec["&id"];
        const { decoder, encoder } = registry.ldapSyntaxes.get(oid.toString())!;
        expect(decoder).toBe(syntaxDecoders.subtreeSpec);
        const attribute = getAttributeFromPartialAttribute(registry, new PartialAttribute(
            Buffer.from("testSubtree"),
            [Buffer.from('{ base "cn=Base,o=Example", '
            + `specificExclusions {chopBefore:"${attributeID}=#0c054368696c64"}, maximum 2, `
            + 'specificationFilter not:item:TestClass }')],
        ));
        assert(attribute);
        const [value] = attribute.values;
        const subtree = _decode_SubtreeSpecification(value);
        expect(subtree.base?.map(([atav]) => atav.value.utf8String)).toEqual(["Example", "Base"]);
        expect(subtree.maximum).toBe(2);
        const exclusion = subtree.specificExclusions?.[0];
        assert(exclusion && "chopBefore" in exclusion);
        const [child] = exclusion.chopBefore[0];
        expect(child.type_.toString()).toBe(attributeID.toString());
        expect(child.value.utf8String).toBe("Child");
        const refinement = subtree.specificationFilter;
        assert(refinement && "not" in refinement && "item" in refinement.not);
        expect(refinement.not.item.toString()).toBe(objectClassID.toString());
        const encoded = encoder!({ oid }, value);
        expect(decoder!({ oid }, encoded, decoderOptions).toBytes()).toEqual(value.toBytes());
    });

    test("resolves an OID descriptor when decoding an LDAP attribute value", () => {
        expect(registry.ldapSyntaxes.get(oidSyntax["&id"].toString())?.decoder).toBe(syntaxDecoders.oid);
        const attribute = getAttributeFromPartialAttribute(registry, new PartialAttribute(
            Buffer.from("testOid"),
            [Buffer.from("TestClass")],
        ));
        expect(attribute?.values[0].objectIdentifier.toString()).toBe(objectClassID.toString());
    });
});

// UiiFormat ::= SEQUENCE {
//     baseObject  URI  OPTIONAL,
//     subset      ENUMERATED {
//         baseObject   (0),
//         oneLevel     (1),
//         wholeSubtree (2) } DEFAULT baseObject,
//     next        CHOICE {
//         length      INTEGER,
//         filter      UiiFilter } }

// UiiFilter ::= CHOICE {
//     item  [0]  UiiItem,
//     and   [1]  SET OF UiiFilter,
//     or    [2]  SET OF UiiFilter,
//     not   [3]  UiiFilter }

// UiiItem ::= SEQUENCE {
//     type   ATTRIBUTE.&id,
//     length INTEGER OPTIONAL }

describe("getUIIFormDecoder", () => {

    test("works with a simple input", () => {
        const decoder = getUIIFormDecoder(ctx);
        const str = `{ baseObject "https://google.com", subset oneLevel, next length:3 }`;
        const value = decoder({ descriptor: "uiiFormat" }, Buffer.from(str, "utf-8"), getLDAPSyntaxDecoderOptions(ctx));
        const decoded = _decode_UiiFormat(value);
        expect(decoded.baseObject).toEqual("https://google.com");
        expect(decoded.subset).toEqual(1);
        assert("length" in decoded.next);
        expect(decoded.next.length).toBe(3);
    });

    test("works with a filter input", () => {
        const decoder = getUIIFormDecoder(ctx);
        const str = `{ baseObject "https://google.com", next filter:or:{ and:{ item:{ type commonName }, item: { type 2.5.4.4, length 5 }}, not:item:{ type commonName, length 15 } } }`;
        const value = decoder({ descriptor: "uiiFormat" }, Buffer.from(str, "utf-8"), getLDAPSyntaxDecoderOptions(ctx));
        const decoded = _decode_UiiFormat(value);
        expect(decoded.baseObject).toEqual("https://google.com");
        // expect(decoded.subset).toBeUndefined(); defaults to 0, which is fine and correct.
        assert("filter" in decoded.next);
        assert("or" in decoded.next.filter);
        expect(decoded.next.filter.or).toHaveLength(2);
        assert("and" in decoded.next.filter.or[0]);
        assert("not" in decoded.next.filter.or[1]);
        expect(decoded.next.filter.or[0].and).toHaveLength(2);
        assert("item" in decoded.next.filter.or[0].and[0]);
        assert("item" in decoded.next.filter.or[0].and[1]);
        assert("item" in decoded.next.filter.or[1].not);
        const item1 = decoded.next.filter.or[0].and[0].item;
        const item2 = decoded.next.filter.or[0].and[1].item;
        const item3 = decoded.next.filter.or[1].not.item;
        expect(item1.type_.toString()).toBe("2.5.4.3");
        expect(item1.length).toBeUndefined();
        expect(item2.type_.toString()).toBe("2.5.4.4");
        expect(item2.length).toBe(5);
        expect(item3.type_.toString()).toBe("2.5.4.3");
        expect(item3.length).toBe(15);
    });

});

// EpcFormat ::= SEQUENCE {
//     fields          SEQUENCE SIZE (1..MAX) OF SEQUENCE {
//       bits            INTEGER,
//       charField       CHOICE {
//         characters  [0] INTEGER,
//         maxValue    [1] INTEGER },
//       result          ENUMERATED {
//         numericPad     (0),
//         numeric        (1),
//         alpha7bits     (2) } DEFAULT numericPad },
//     digitShift  [0] INTEGER                        OPTIONAL,
//     checkCalc   [1] INTEGER                        OPTIONAL,
//     urnPrefix       UTF8String                     OPTIONAL }
describe("epcForm decoder", () => {

    test("works", () => {
        const fields_str = `{ { bits 15, charField maxValue:5, result alpha7bits }, { bits 2, charField characters:3 } }`
        const str = `{ fields ${fields_str}, digitShift 2, checkCalc 5, urnPrefix "arcvoodle" }`;
        const value = epcForm({ descriptor: "epcFormat" }, Buffer.from(str, "utf-8"), getLDAPSyntaxDecoderOptions(ctx));
        const decoded = _decode_EpcFormat(value);
        expect(decoded.fields).toHaveLength(2);
        expect(decoded.fields[0].bits).toBe(15);
        assert("maxValue" in decoded.fields[0].charField);
        expect(decoded.fields[0].charField.maxValue).toBe(5);
        expect(decoded.fields[0].result).toBe(2);
        expect(decoded.fields[1].bits).toBe(2);
        assert("characters" in decoded.fields[1].charField);
        expect(decoded.fields[1].charField.characters).toBe(3);
        expect(decoded.fields[1].result).toBe(0);
    });

});
