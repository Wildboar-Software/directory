import { createEqualityMatcher, MATCH_FLAG_APPROXIMATE } from "@wildboar/x500";
import { _decode_NameAndOptionalUID } from "@wildboar/x500/SelectedAttributeTypes";
import { distinguishedNameMatchTyped } from "@wildboar/x500/matching/equality";

// Approximate unique-member matching ignores the optional UID.
export
const uniqueMemberMatch = createEqualityMatcher(
    (el) => _decode_NameAndOptionalUID(el).dn,
    (assertion, value, getEqualityMatcher, flags = 0) => distinguishedNameMatchTyped(
        assertion,
        _decode_NameAndOptionalUID(value).dn,
        getEqualityMatcher,
        flags & ~MATCH_FLAG_APPROXIMATE,
    ),
);

export default uniqueMemberMatch;
