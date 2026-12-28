import type { Context } from "../../types/index.js";
import { createEqualityMatcher } from "@wildboar/x500";
import {
    _decode_RelativeDistinguishedName,
} from "@wildboar/x500/InformationFramework";
import { compareRelativeDistinguishedName } from "@wildboar/dn";
import getNamingMatcherGetter from "../../x500/getNamingMatcherGetter.js";

export
function getRDNMatcher (ctx: Context) {
    const namingMandatories = getNamingMatcherGetter(ctx);
    return createEqualityMatcher(
        _decode_RelativeDistinguishedName,
        (assertion, value) => compareRelativeDistinguishedName(
            assertion,
            _decode_RelativeDistinguishedName(value),
            namingMandatories,
        ),
    );
}

export default getRDNMatcher;
