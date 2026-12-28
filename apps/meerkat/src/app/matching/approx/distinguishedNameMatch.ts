import { createEqualityMatcher, MATCH_FLAG_APPROXIMATE } from "@wildboar/x500";
import { _decode_DistinguishedName } from "@wildboar/x500/InformationFramework";
import { distinguishedNameMatchTyped } from "@wildboar/x500/matching/equality";

// Approximate DN matching ignores the last RDN.
export
const distinguishedNameMatch = createEqualityMatcher(
    (el) => _decode_DistinguishedName(el).slice(0, -1),
    (assertion, value, getEqualityMatcher, flags = 0) => distinguishedNameMatchTyped(
        assertion,
        _decode_DistinguishedName(value).slice(0, -1),
        getEqualityMatcher,
        flags & ~MATCH_FLAG_APPROXIMATE,
    ),
);

export default distinguishedNameMatch;
