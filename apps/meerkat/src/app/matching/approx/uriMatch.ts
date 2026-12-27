import { createEqualityMatcher } from "@wildboar/x500";
import { URL } from "node:url";

export
const uriMatch = createEqualityMatcher(
    (el) => new URL(el.utf8String.toLowerCase()),
    (a, value) => {
        const v: URL = new URL(value.utf8String.toLowerCase());

        const portMatches: boolean = a.port !== ""
            ? a.port === v.port
            : true;

        return (
            (a.protocol.replace(/s/g, "") === v.protocol.replace(/s/g, ""))
            && (a.hostname === v.hostname)
            && portMatches
            && (v.pathname.startsWith(a.pathname))
        );
    },
);

export default uriMatch;
