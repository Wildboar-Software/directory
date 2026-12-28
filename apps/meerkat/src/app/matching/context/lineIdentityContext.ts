import { Buffer } from "node:buffer";
import type { ContextMatcher } from "@wildboar/x500";

export
const lineIdentityContext: ContextMatcher = (assertion, values) => {
    const a = assertion.octetString;
    for (const value of values) {
        if (!Buffer.compare(a, value.octetString)) {
            return true;
        }
    }
    return false;
};
