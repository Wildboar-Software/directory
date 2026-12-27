import { createEqualityMatcher, type Matcher } from "@wildboar/x500";

export
function getGeneralizedTimeMatch (toleratedImprecision: number): Matcher {
    return createEqualityMatcher(
        (el) => el.generalizedTime.valueOf(),
        (a, value) => {
            const v: number = value.generalizedTime.valueOf();
            const imprecision = Math.abs(a - v);
            return (imprecision <= toleratedImprecision);
        },
    );
}

export default getGeneralizedTimeMatch;
