import type { Context } from "../../types/index.js";
import { compareRDNSequence } from "@wildboar/dn";
import { createEqualityMatcher, directoryStringToString } from "@wildboar/x500";
import {
    _decode_PolicySpecification,
} from "@wildboar/parity-schema/src/lib/modules/TraderDefinitions/PolicySpecification.ta.js";
import getNamingMatcherGetter from "../../x500/getNamingMatcherGetter.js";

// The definition of this rule is so vague that it almost doesn't exist.
// This seems like the proper implementation.
export
function getPolicySpecificationMatcher (ctx: Context) {
    const namingMatcher = getNamingMatcherGetter(ctx);
    return createEqualityMatcher(
        _decode_PolicySpecification,
        (a, value) => {
            const v = _decode_PolicySpecification(value);
            if (("stringRule" in a) && ("stringRule" in v)) {
                return directoryStringToString(a.stringRule) === directoryStringToString(v.stringRule);
            }
            if (("policyObjectId" in a) && ("policyObjectId" in v)) {
                return compareRDNSequence(a.policyObjectId, v.policyObjectId, namingMatcher);
            }
            return false;
        },
    );
}

export default getPolicySpecificationMatcher;
