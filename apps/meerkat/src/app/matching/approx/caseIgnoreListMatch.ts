import { createEqualityMatcher, type Matcher } from "@wildboar/x500";
import {
    _decode_UnboundedDirectoryString as _decode_UDS,
} from "@wildboar/x500/SelectedAttributeTypes";
import { directoryStringToString } from "@wildboar/x500";

export
function getCaseIgnoreListMatch (tolerateDeviations: number): Matcher {
    return createEqualityMatcher(
        (el) => el.sequence.map((s) => directoryStringToString(_decode_UDS(s)).trim().toLowerCase()),
        (a, value) => {
            const v: string[] = value.sequence
                .map((v) => directoryStringToString(_decode_UDS(v)).trim().toLowerCase());
            let failBudget: number = tolerateDeviations;
            const len = Math.min(a.length, v.length);
            for (let i = 0; i < len; i++) {
                if (a[i] !== v[i]) {
                    failBudget--;
                }
                if (failBudget <= 0) {
                    return false;
                }
            }
            return true;
        },
    );
}

export default getCaseIgnoreListMatch;
