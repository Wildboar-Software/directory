import { createEqualityMatcher, type Matcher } from "@wildboar/x500";
import { distance } from "fastest-levenshtein";

function normalizeUserPart (str: string): string {
    return str
        .replace(/\./g, "")
        .replace(/-/g, "")
        .replace(/_/g, "")
        ;
}

export
function getIntEmailMatch (tolerateDeviations: number): Matcher {
    return createEqualityMatcher(
        (el) => el.utf8String.toLowerCase(),
        (a, value) => {
            const v = value.utf8String.toLowerCase();
            const [ auser ] = a.split("@");
            const [ vuser ] = v.split("@");
            const deviations = distance(
                normalizeUserPart(auser),
                normalizeUserPart(vuser),
            );
            return (deviations <= tolerateDeviations);
        },
    );
}

export default getIntEmailMatch;
