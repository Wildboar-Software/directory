import {
    createSubstringsMatcher,
    matchStringSubstrings,
    type AssertedSubstring,
} from "@wildboar/x500";
import { decodeFilterPieces } from "@wildboar/x500/matching/substring";

const prepare = (text: string): string => text.trim().replace(/\s+/g, " ");

export
const caseExactIA5SubstringsMatch = createSubstringsMatcher<AssertedSubstring<string>[]>(
    (el) => [{ any_: prepare(el.ia5String) }],
    (assertion, value, _getMatcher, flags) => matchStringSubstrings(prepare(value.ia5String), assertion, flags),
    (items, flags) => decodeFilterPieces(items, (el) => prepare(el.ia5String), "caseExactIA5SubstringsMatch", flags),
);

export default caseExactIA5SubstringsMatch;
