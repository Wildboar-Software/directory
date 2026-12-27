import type { ASN1Element, OBJECT_IDENTIFIER } from "@wildboar/asn1";
import type { ContextMatcher } from "@wildboar/x500";
import type { Context, ContextAssertion } from "@wildboar/x500/InformationFramework";

const MAX_CONTEXT_VALUES = 100;

/**
 * Keep Meerkat's context selection behavior with v3 matchers. X.500 3.0.0
 * truncates stored values to the assertion's length, so an assertion with
 * one value can otherwise only match the first value of a stored context.
 */
export function evaluateContextAssertion(
    assertion: ContextAssertion,
    contexts: readonly Context[],
    getMatcher: (type: OBJECT_IDENTIFIER) => ContextMatcher | undefined,
    determineAbsentMatch: (type: OBJECT_IDENTIFIER) => boolean,
    getEqualityMatcher?: Parameters<ContextMatcher>[2],
): boolean {
    const matcher = getMatcher(assertion.contextType);
    if (!matcher) {
        return false;
    }

    let present = false;
    let fallback = false;
    const values: ASN1Element[] = [];
    for (const context of contexts) {
        if (!context.contextType.isEqualTo(assertion.contextType)) {
            continue;
        }
        present = true;
        const remaining = MAX_CONTEXT_VALUES - values.length;
        if (context.contextValues.length > remaining) {
            return false;
        }
        values.push(...context.contextValues);
        fallback ||= context.fallback === true;
    }
    if (!present) {
        return determineAbsentMatch(assertion.contextType);
    }
    if (assertion.contextValues.length > MAX_CONTEXT_VALUES) {
        return false;
    }

    try {
        return assertion.contextValues.some((value) => matcher(value, values.values(), getEqualityMatcher) === true)
            || (fallback && determineAbsentMatch(assertion.contextType));
    } catch {
        return false;
    }
}
