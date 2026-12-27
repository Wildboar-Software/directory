import { compareElements, type ContextMatcher } from "@wildboar/x500";

export const matchContextByEncoding: ContextMatcher = (assertion, values) => {
    for (const value of values) {
        if (compareElements(assertion, value)) {
            return true;
        }
    }
    return false;
};
