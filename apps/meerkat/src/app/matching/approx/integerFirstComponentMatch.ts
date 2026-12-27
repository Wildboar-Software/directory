import { createEqualityMatcher, type Matcher } from "@wildboar/x500";
import type { INTEGER } from "@wildboar/asn1";

export
function getIntegerFirstComponentMatch (percentToleration: number): Matcher {
    return createEqualityMatcher(
        (el) => el.integer,
        (a, value) => {
            const v: INTEGER = value.sequence[0].integer;
            const percentIncorrect = Math.abs(Number((BigInt(v) - BigInt(a)) / BigInt(v))) * 100;
            return (percentIncorrect <= percentToleration);
        },
        undefined,
        true,
    );
}

export default getIntegerFirstComponentMatch;
