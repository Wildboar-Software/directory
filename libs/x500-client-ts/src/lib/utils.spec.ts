import { describe, expect, it, vi } from "vitest";
import { ObjectIdentifier } from "@wildboar/asn1";
import { DER, _encodeUTF8String } from "@wildboar/asn1/functional";
import { destringifyDN } from "./destringifyDN.js";

describe("destringifyDN", () => {
    it("uses the supplied schema and value parser in input RDN order", () => {
        const custom = ObjectIdentifier.fromString("1.2.3.4");
        const nameToOID = vi.fn((name: string) => name === "custom" ? custom : undefined);
        const valueParser = vi.fn((value: string) => _encodeUTF8String(value, DER));
        const dn = destringifyDN("2.5.4.11=People,Custom=Alice\\, Bob", nameToOID, valueParser);

        expect(dn.map(([atav]) => atav.type_.toString())).toEqual(["2.5.4.11", "1.2.3.4"]);
        expect(nameToOID.mock.calls).toEqual([["custom"]]);
        expect(valueParser.mock.calls).toEqual([["People"], ["Alice, Bob"]]);
    });

    it("passes BER hexstrings through without calling the string value parser", () => {
        const custom = ObjectIdentifier.fromString("1.2.3.4");
        const valueParser = vi.fn((value: string) => _encodeUTF8String(value, DER));
        const dn = destringifyDN("custom=#0401ab", () => custom, valueParser);

        expect(dn[0][0].value.octetString).toEqual(Uint8Array.of(0xab));
        expect(valueParser).not.toHaveBeenCalled();
    });
});
