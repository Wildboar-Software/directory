import {
    createSubstringsMatcher,
    MATCH_FLAG_DEBUG,
    MATCH_FLAG_VALUE_NORMALIZED,
    prepString,
    type AssertedSubstring,
    type TypedEquationFunction,
} from "@wildboar/x500";
import {
    decodeCaseIgnoreIA5SubstringsMatchAssertion,
    decodeFilterPieces,
    matchPreparedString,
    normalizePieces,
} from "@wildboar/x500/matching/substring";

const RULE = "caseExactIA5SubstringsMatch";

const matchValue: TypedEquationFunction<AssertedSubstring<string>[]> = (
    assertion, value, _getEqualityMatcher, flags = 0,
) => {
    const raw = value.ia5String;
    if (flags & MATCH_FLAG_VALUE_NORMALIZED) {
        return matchPreparedString(assertion, raw, value, flags, RULE);
    }

    const prepared = prepString(raw);
    if (!prepared) {
        if (flags & MATCH_FLAG_DEBUG) {
            console.error(`@wildboar/x500: debug: ${RULE}: stored value failed string preparation`);
        }
        return undefined;
    }
    return matchPreparedString(assertion, prepared, value, flags, RULE);
};

/**
 * Compare IA5 values without folding case. Encoded `SubstringAssertion`
 * pieces are directory strings; substrings filter pieces are IA5 strings.
 */
export
const caseExactIA5SubstringsMatch = createSubstringsMatcher<AssertedSubstring<string>[]>(
    // The upstream decoder only decodes the assertion; it doesn't fold case.
    decodeCaseIgnoreIA5SubstringsMatchAssertion,
    matchValue,
    (items, flags) => decodeFilterPieces(items, (el) => el.ia5String, RULE, flags),
    (pieces, el) => normalizePieces(pieces, prepString, RULE, el),
);

export default caseExactIA5SubstringsMatch;
