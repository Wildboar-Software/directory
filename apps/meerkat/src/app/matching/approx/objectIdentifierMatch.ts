import { createEqualityMatcher } from "@wildboar/x500";

export
const objectIdentifierMatch = createEqualityMatcher(
    (el) => el.objectIdentifier.nodes,
    (a, value) => {
        const v: number[] = value.objectIdentifier.nodes;
        const len = Math.min(a.length, v.length);
        for (let i = 0; i < len; i++) {
            if (a[i] !== v[i]) {
                return false;
            }
        }
        return true;
    },
);

export default objectIdentifierMatch;
