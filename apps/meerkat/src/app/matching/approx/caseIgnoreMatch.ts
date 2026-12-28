import { createEqualityMatcher, type Matcher } from "@wildboar/x500";
import {
    _decode_UnboundedDirectoryString as _decode_UDS,
} from "@wildboar/x500/SelectedAttributeTypes";
import { directoryStringToString } from "@wildboar/x500";
import { distance } from "fastest-levenshtein";

export
function getCaseIgnoreMatch (tolerateDeviations: number): Matcher {
    return createEqualityMatcher(
        (el) => directoryStringToString(_decode_UDS(el)),
        (a, value) => {
            const v: string = directoryStringToString(_decode_UDS(value));
            const deviations = distance(a.trim().toLowerCase(), v.trim().toLowerCase());
            return (deviations <= tolerateDeviations);
        },
    );
}

export default getCaseIgnoreMatch;
