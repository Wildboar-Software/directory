import { createEqualityMatcher } from "@wildboar/x500";

// I can't find any documentation on how this is supposed to work, but I copied
// this implementation from OpenLDAP.
// See:
// https://github.com/openldap/openldap/blob/98a0029daeb8aaa7bc58428ad3f94eface7f997b/servers/slapd/schema_init.c#L3144
export
const matcher = createEqualityMatcher(
    (el) => Number(el.integer),
    (a, value) => {
        const v = Number(value.integer);
        return ((a & v) === a);
    },
);

export default matcher;
