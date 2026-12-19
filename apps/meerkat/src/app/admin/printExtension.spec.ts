import { ObjectIdentifier } from "@wildboar/asn1";
import { DER } from "@wildboar/asn1/functional";
import { Extension } from "@wildboar/pki-stub";
import {
    AuthorityKeyIdentifier,
    BasicConstraintsSyntax,
    authorityKeyIdentifier,
    basicConstraints,
    subjectAltName,
} from "@wildboar/x500/CertificateExtensions";
import type { Context } from "../types/index.js";
import { printExtensionValue, renderExtension } from "./printExtension.js";

const ctx = {} as Context;

describe("printExtensionValue", () => {
    it("prints basicConstraints", () => {
        const value = basicConstraints.encoderFor["&ExtnType"]!(new BasicConstraintsSyntax(true, 10), DER);
        const ext = new Extension(basicConstraints["&id"]!, true, value.toBytes());
        expect(printExtensionValue(ctx, ext)).toEqual([
            "cA: TRUE",
            "pathLenConstraint: 10",
        ]);
    });

    it("prints the default value of basicConstraints.cA", () => {
        const value = basicConstraints.encoderFor["&ExtnType"]!(new BasicConstraintsSyntax(undefined, undefined), DER);
        const ext = new Extension(basicConstraints["&id"]!, false, value.toBytes());
        expect(printExtensionValue(ctx, ext)).toEqual([ "cA: FALSE" ]);
    });

    it("prints a SEQUENCE OF GeneralName", () => {
        const value = subjectAltName.encoderFor["&ExtnType"]!([
            { dNSName: "example.com" },
            { uniformResourceIdentifier: "https://example.com/" },
        ], DER);
        const ext = new Extension(subjectAltName["&id"]!, false, value.toBytes());
        expect(printExtensionValue(ctx, ext)).toEqual([
            "- dNSName:example.com",
            "- uniformResourceIdentifier:https://example.com/",
        ]);
    });

    it("prints nested structures", () => {
        const value = authorityKeyIdentifier.encoderFor["&ExtnType"]!(new AuthorityKeyIdentifier(
            new Uint8Array([ 0xDE, 0xAD, 0xBE, 0xEF ]),
            [ { dNSName: "ca.example.com" } ],
            new Uint8Array([ 0x01, 0x02 ]),
        ), DER);
        const ext = new Extension(authorityKeyIdentifier["&id"]!, false, value.toBytes());
        expect(printExtensionValue(ctx, ext)).toEqual([
            "keyIdentifier: deadbeef",
            "authorityCertIssuer:",
            "  - dNSName:ca.example.com",
            "authorityCertSerialNumber: 0102",
        ]);
    });

    it("returns undefined for unrecognized extensions", () => {
        const ext = new Extension(ObjectIdentifier.fromString("1.3.6.1.4.1.99999.1"), false, new Uint8Array([ 0x05, 0x00 ]));
        expect(printExtensionValue(ctx, ext)).toBeUndefined();
    });
});

describe("renderExtension", () => {
    it("puts the human-readable value under the hexadecimal", () => {
        const value = basicConstraints.encoderFor["&ExtnType"]!(new BasicConstraintsSyntax(true, 10), DER);
        const ext = new Extension(basicConstraints["&id"]!, true, value.toBytes());
        expect(renderExtension(ctx, ext)).toEqual({
            key: "Extension: basicConstraints (2.5.29.19, critical)",
            value: "30060101ff02010a\r\n\r\ncA: TRUE\r\npathLenConstraint: 10",
        });
    });

    it("prints only hexadecimal for unrecognized extensions", () => {
        const ext = new Extension(ObjectIdentifier.fromString("1.3.6.1.4.1.99999.1"), true, new Uint8Array([ 0x05, 0x00 ]));
        expect(renderExtension(ctx, ext)).toEqual({
            key: "Extension: 1.3.6.1.4.1.99999.1 (critical)",
            value: "0500",
        });
    });

    it("tolerates malformed extension values", () => {
        const ext = new Extension(basicConstraints["&id"]!, false, new Uint8Array([ 0x04, 0x00 ]));
        expect(renderExtension(ctx, ext)).toEqual({
            key: "Extension: basicConstraints (2.5.29.19)",
            value: "0400\r\n\r\n(Malformed extension value)",
        });
    });
});
