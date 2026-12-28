import { createEqualityMatcher, type Matcher } from "@wildboar/x500";

export
function getUTCTimeMatch (toleratedImprecision: number): Matcher {
    return createEqualityMatcher(
        (el) => el.utcTime.valueOf(),
        (a, value) => {
            const v: number = value.utcTime.valueOf();
            const imprecision = Math.abs(a - v);
            return (imprecision <= toleratedImprecision);
        },
    );
}

export default getUTCTimeMatch;
