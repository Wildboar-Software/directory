import { ObjectIdentifier } from "@wildboar/asn1";
import { DER, _encodeObjectIdentifier } from "@wildboar/asn1/functional";
import { Context, ContextAssertion } from "@wildboar/x500/InformationFramework";
import { localeContext } from "@wildboar/x500/matching/context";
import { localeContext as locale } from "@wildboar/x500/SelectedAttributeTypes";
import { evaluateContextAssertion } from "./evaluateContextAssertion.js";

const type = locale["&id"];
const english = _encodeObjectIdentifier(ObjectIdentifier.fromString("1.2.3"), DER);
const greek = _encodeObjectIdentifier(ObjectIdentifier.fromString("1.2.4"), DER);
const assertion = new ContextAssertion(type, [greek]);
const getMatcher = () => localeContext;

describe("Meerkat context assertion selection", () => {
    it("matches a non-first stored locale even with just one asserted value", () => {
        expect(evaluateContextAssertion(assertion, [new Context(type, [english, greek])], getMatcher, () => false))
            .toBe(true);
    });

    it("applies the absent-match policy to absent and fallback contexts", () => {
        const evaluate = (contexts: Context[], absentMatch: boolean) =>
            evaluateContextAssertion(assertion, contexts, getMatcher, () => absentMatch);
        const unmatched = new Context(type, [english], false);
        const fallback = new Context(type, [english], true);
        expect(evaluate([], true)).toBe(true);
        expect(evaluate([unmatched], true)).toBe(false);
        expect(evaluate([fallback], true)).toBe(true);
        expect(evaluate([fallback], false)).toBe(false);
    });

    it("rejects unknown context types even when absent matching is enabled", () => {
        expect(evaluateContextAssertion(assertion, [], () => undefined, () => true)).toBe(false);
    });

    it("forwards the optional equality matcher getter to the context rule", () => {
        const getEqualityMatcher = () => undefined;
        const match = vi.fn(localeContext);
        evaluateContextAssertion(assertion, [new Context(type, [greek])], () => match, () => false, getEqualityMatcher);
        expect(match).toHaveBeenCalledWith(greek, expect.anything(), getEqualityMatcher);
    });
});
