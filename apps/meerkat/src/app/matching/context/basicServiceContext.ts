import type { ContextMatcher } from "@wildboar/x500";

export
const basicServiceContext: ContextMatcher = (assertion, values) => {
    const a = assertion.integer;
    for (const value of values) {
        if (a === value.integer) {
            return true;
        }
    }
    return false;
};
