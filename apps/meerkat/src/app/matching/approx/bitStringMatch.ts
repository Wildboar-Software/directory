import { createEqualityMatcher, type Matcher } from "@wildboar/x500";

export
function getBitStringMatch (tolerateDeviations: number): Matcher {
    return createEqualityMatcher(
        (el) => el.bitString,
        (a, value) => {
            const b = value.bitString;
            const len = Math.min(a.length, b.length);
            let tolerationBudget: number = tolerateDeviations;
            for (let i = 0; i < len; i++) {
                if (a[i] !== b[i]) {
                    tolerationBudget--;
                }
                if (tolerationBudget <= 0) {
                    return false;
                }
            }
            return true;
        },
    );
}

export default getBitStringMatch;
