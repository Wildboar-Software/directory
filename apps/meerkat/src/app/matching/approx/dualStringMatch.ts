import { createEqualityMatcher, type Matcher } from "@wildboar/x500";
import {
    DualStringSyntax,
    _decode_DualStringSyntax,
} from "@wildboar/x500/AttributeCertificateDefinitions";
import { directoryStringToString } from "@wildboar/x500";
import { distance } from "fastest-levenshtein";

export
function getDualStringMatch (tolerateDeviations: number): Matcher {
    return createEqualityMatcher(
        _decode_DualStringSyntax,
        (a, value) => {
            const v: DualStringSyntax = _decode_DualStringSyntax(value);
            const operationDeviations = distance(
                directoryStringToString(a.operation),
                directoryStringToString(v.operation),
            );
            const objectDeviations = distance(
                directoryStringToString(a.object),
                directoryStringToString(v.object),
            );
            return ((operationDeviations + objectDeviations) <= tolerateDeviations);
        },
    );
}

export default getDualStringMatch;
