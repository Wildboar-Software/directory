import { createEqualityMatcher } from "@wildboar/x500";
import { _decode_SigningTime } from "@wildboar/pkcs/PKCS-9";
import { getDateFromTime } from "@wildboar/x500";

export
const signingTimeMatch = createEqualityMatcher(
    (el) => getDateFromTime(_decode_SigningTime(el)).toISOString().slice(0, 19),
    (a, value) => {
        const v = getDateFromTime(_decode_SigningTime(value)).toISOString().slice(0, 19);
        return (a === v);
    },
);

export default signingTimeMatch;
