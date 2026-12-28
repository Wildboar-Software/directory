import { createEqualityMatcher } from "@wildboar/x500";
import {
    _decode_UnboundedDirectoryString,
} from "@wildboar/x500/SelectedAttributeTypes";
import { directoryStringToString } from "@wildboar/x500";
import { doubleMetaphone } from "double-metaphone";

/* OpenLDAP uses a flexible choice of phonetic algorithms with
metaphone (I think version 1) being the default. Since
double-metaphone's first return value is the same as metaphone 1
(I think), it should be fine to use double-metaphone here. */
export
const matcher = createEqualityMatcher(
    (el) => doubleMetaphone(directoryStringToString(_decode_UnboundedDirectoryString(el)).trim()),
    (a, value) => {
        const v = directoryStringToString(_decode_UnboundedDirectoryString(value)).trim();
        const [ a1, a2 ] = a;
        const [ v1, v2 ] = doubleMetaphone(v);
        return (a1 === v1 || a1 === v2 || a2 === v1 || a2 === v2);
    },
);

export default matcher;
