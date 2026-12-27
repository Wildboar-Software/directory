import { Buffer } from "node:buffer";
import {
    DER,
    _encodeGeneralizedTime,
    _encodeIA5String,
    _encodeOctetString,
    _encodePrintableString,
    _encodeUTF8String,
} from "@wildboar/asn1/functional";
import { matchingRules, MATCH_FLAG_APPROXIMATE } from "@wildboar/x500";
import {
    Attribute,
    AttributeTypeAndValue,
    _encode_DistinguishedName,
} from "@wildboar/x500/InformationFramework";
import { caseIgnoreMatch } from "@wildboar/x500/matching/equality";
import { commonName } from "@wildboar/x500/SelectedAttributeTypes";
import {
    ORAddress,
    ORName,
    _encode_ORAddress,
    _encode_ORName,
} from "@wildboar/x400/MTSAbstractService";
import * as msRules from "@wildboar/x400/MSMatchingRules";
import * as msMatchers from "@wildboar/x400/matching/equality";
import { caseExactIA5SubstringsMatch } from "@wildboar/parity-schema/src/lib/modules/OpenLDAP/caseExactIA5SubstringsMatch.oa.js";
import { uuidMatch } from "@wildboar/parity-schema/src/lib/modules/UUID/uuidMatch.oa.js";
import { uuidOrderingMatch } from "@wildboar/parity-schema/src/lib/modules/UUID/uuidOrderingMatch.oa.js";
import loadMatchingRules from "../init/loadMatchingRules.js";
import type { Context } from "../types/index.js";

const ctx = {
    equalityMatchingRules: new Map(),
    orderingMatchingRules: new Map(),
    substringsMatchingRules: new Map(),
    approxMatchingRules: new Map(),
    systemProposedRelaxations: new Map(),
    systemProposedTightenings: new Map(),
} satisfies Partial<Context> as Context;
loadMatchingRules(ctx);

function directoryString(text: string) {
    return _encodeUTF8String(text, DER);
}

describe("registered matching rules", () => {
    it("uses the O/R address matcher to normalize case and whitespace", () => {
        const { matcher } = ctx.equalityMatchingRules.get(msRules.oRAddressMatch["&id"].toString())!;
        const assertion = _encode_ORAddress(ORAddress.fromString("O=  North   Star;S=SMITH"), DER);
        const stored = _encode_ORAddress(ORAddress.fromString("O=north star;S=Smith"), DER);
        expect(matcher(assertion, new Attribute(commonName["&id"], [stored]))).toBe(true);
    });

    it("requires each O/R address substring, including nested personal-name fields", () => {
        const { matcher } = ctx.equalityMatchingRules.get(msRules.oRAddressSubstringElementsMatch["&id"].toString())!;
        const assertion = _encode_ORAddress(ORAddress.fromString("O=Star;S=mit"), DER);
        const stored = _encode_ORAddress(ORAddress.fromString("O=North Star;S=Smith"), DER);
        const mismatch = _encode_ORAddress(ORAddress.fromString("O=Star;S=jones"), DER);
        const absent = _encode_ORAddress(ORAddress.fromString("O=Star"), DER);
        const value = new AttributeTypeAndValue(commonName["&id"], stored);
        expect(matcher(assertion, value)).toBe(true);
        expect(matcher(stored, value)).toBe(true);
        expect(matcher(mismatch, value)).toBe(false);
        expect(matcher(assertion, new AttributeTypeAndValue(commonName["&id"], absent))).toBe(false);
    });

    it("finds a single O/R name element at different nesting levels", () => {
        const { matcher } = ctx.equalityMatchingRules.get(msRules.oRNameSingleElementMatch["&id"].toString())!;
        const address = ORAddress.fromString("O=North Star;S=Smith;G=Alice");
        const stored = _encode_ORName(new ORName(address.built_in_standard_attributes), DER);
        const value = new AttributeTypeAndValue(commonName["&id"], stored);
        expect(matcher(_encodePrintableString("north star", DER), value)).toBe(true);
        expect(matcher(_encodePrintableString("alice", DER), value)).toBe(true);
        expect(matcher(_encodePrintableString("al", DER), value)).toBe(false);
    });

    it("registers the distinct exact and elements redirection matchers under the correct OIDs", () => {
        expect(ctx.equalityMatchingRules.get(msRules.redirectionOrDLExpansionMatch["&id"].toString())?.matcher)
            .toBe(msMatchers.redirectionOrDLExpansionMatch);
        expect(ctx.equalityMatchingRules.get(msRules.redirectionOrDLExpansionElementsMatch["&id"].toString())?.matcher)
            .toBe(msMatchers.redirectionOrDLExpansionElementsMatch);
    });

    it("compares all 16 UUID octets for equality and ordering", () => {
        const { matcher: equals } = ctx.equalityMatchingRules.get(uuidMatch["&id"].toString())!;
        const { matcher: order } = ctx.orderingMatchingRules.get(uuidOrderingMatch["&id"].toString())!;
        const encode = (text: string) => _encodeOctetString(Buffer.from(text.replaceAll("-", ""), "hex"), DER);
        const a = encode("35027d89-fc1a-46e1-8de3-23aee694a49b");
        const equal = encode("35027d89-fc1a-46e1-8de3-23aee694a49b");
        const higher = encode("35027d89-fc1a-46e1-8de3-23aee694a49c");
        expect(equals(a, new Attribute(uuidMatch["&id"], [equal]))).toBe(true);
        expect(equals(a, new Attribute(uuidMatch["&id"], [higher]))).toBe(false);
        expect(equals(a, new Attribute(uuidMatch["&id"], [higher]), undefined, MATCH_FLAG_APPROXIMATE)).toBe(false);
        expect(order.sorter!(a, equal)).toBe(0);
        expect(order.sorter!(a, higher)).toBeLessThan(0);
        expect(order.sorter!(higher, a)).toBeGreaterThan(0);
    });

    it("matches an ordered, anchored sequence of case-sensitive IA5 pieces", () => {
        const { matcher } = ctx.substringsMatchingRules.get(caseExactIA5SubstringsMatch["&id"].toString())!;
        const ia5 = (text: string) => _encodeIA5String(text, DER);
        const assertion = [{ initial: ia5("a") }, { any_: ia5("B") }, { final: ia5("c") }];
        expect(matcher(assertion, new Attribute(commonName["&id"], [ia5("a  B  c")]))).toBe(true);
        expect(matcher(assertion, new Attribute(commonName["&id"], [ia5("a  b  c")]))).toBe(false);
        expect(matcher(assertion, new Attribute(commonName["&id"], [ia5("a c B")]))).toBe(false);
    });

    it("uses stored prefix as an equality rule", () => {
        const id = matchingRules.storedPrefixMatch["&id"].toString();
        const { matcher } = ctx.equalityMatchingRules.get(id)!;
        const stored = new AttributeTypeAndValue(commonName["&id"], directoryString("North"));
        expect(matcher(directoryString("north star"), stored)).toBe(true);
        expect(matcher(directoryString("star north"), stored)).toBe(false);
        expect(ctx.substringsMatchingRules.has(id)).toBe(false);
    });

    it("treats punctuation as a word boundary for word and keyword rules", () => {
        const stored = new AttributeTypeAndValue(commonName["&id"], directoryString("north-star"));
        for (const rule of [matchingRules.wordMatch, matchingRules.keywordMatch]) {
            const { matcher } = ctx.equalityMatchingRules.get(rule["&id"].toString())!;
            expect(matcher(directoryString("north"), stored)).toBe(true);
            expect(matcher(directoryString("northstar"), stored)).toBe(false);
        }
    });

    it("keeps the existing one-day approximation window across attribute values", () => {
        const matcher = ctx.approxMatchingRules.get(matchingRules.generalizedTimeMatch["&id"].toString())!;
        const assertion = _encodeGeneralizedTime(new Date("2026-01-03T00:00:00Z"), DER);
        const near = _encodeGeneralizedTime(new Date("2026-01-02T00:00:00Z"), DER);
        const far = _encodeGeneralizedTime(new Date("2026-01-01T23:59:59Z"), DER);
        expect(matcher(assertion, new Attribute(commonName["&id"], [far, near]))).toBe(true);
        expect(matcher(assertion, new Attribute(commonName["&id"], [far]))).toBe(false);
    });

    it("ignores the last RDN in approximate DN matching, but compares the earlier RDNs using naming equality", () => {
        const matcher = ctx.approxMatchingRules.get(matchingRules.distinguishedNameMatch["&id"].toString())!;
        const dn = (...names: string[]) => _encode_DistinguishedName(
            names.map((name) => [new AttributeTypeAndValue(commonName["&id"], directoryString(name))]),
            DER,
        );
        const value = new AttributeTypeAndValue(commonName["&id"], dn("Example", "Alice"));
        expect(matcher(dn("EXAMPLE", "Bob"), value, () => caseIgnoreMatch, MATCH_FLAG_APPROXIMATE)).toBe(true);
        expect(matcher(dn("Examples", "Alice"), value, () => caseIgnoreMatch, MATCH_FLAG_APPROXIMATE)).toBe(false);
    });
});
