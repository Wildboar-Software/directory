import { createEqualityMatcher, type Matcher } from "@wildboar/x500";
import { distance } from "fastest-levenshtein";

export
function getCaseIgnoreIA5Match (tolerateDeviations: number): Matcher {
    return createEqualityMatcher(
        (el) => el.ia5String.trim().toLowerCase(),
        (a, value) => {
            const deviations = distance(
                a,
                value.ia5String.trim().toLowerCase(),
            );
            return (deviations <= tolerateDeviations);
        },
    );
}

export default getCaseIgnoreIA5Match;
