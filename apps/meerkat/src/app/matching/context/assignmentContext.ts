import type { Context } from "../../types/index.js";
import { compareRDNSequence } from "@wildboar/dn";
import type { ContextMatcher } from "@wildboar/x500";
import getNamingMatcherGetter from "../../x500/getNamingMatcherGetter.js";
import {
    _decode_DistinguishedName,
} from "@wildboar/x500/InformationFramework";

export
function getAssignmentContext (ctx: Context): ContextMatcher {
    const namingMatcher = getNamingMatcherGetter(ctx);
    return (assertion, values) => {
        const a = _decode_DistinguishedName(assertion);
        for (const value of values) {
            if (compareRDNSequence(a, _decode_DistinguishedName(value), namingMatcher)) {
                return true;
            }
        }
        return false;
    };
}
