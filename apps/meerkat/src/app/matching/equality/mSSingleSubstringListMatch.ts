import { _decodeSequence } from "@wildboar/asn1/functional";
import type { ASN1Element } from "@wildboar/asn1";
import type { EqualityMatcher } from "@wildboar/x500";
import {
    _decode_MSString,
} from "@wildboar/x400/MSMatchingRules";
import { msStringToString } from "./orAddressUtilities.js";

export
const mSSingleSubstringListMatch: EqualityMatcher = (
    assertion: ASN1Element,
    value: ASN1Element,
): boolean => {
    const aElements = _decodeSequence(assertion);
    const vElements = _decodeSequence(value);
    if (aElements.length !== vElements.length) {
        return false;
    }
    const a = aElements.map((el) => _decode_MSString(el));
    const v = vElements.map((el) => _decode_MSString(el));
    for (let i = 0; i < v.length; i++) {
        const ai = msStringToString(a[i]).trim().replace(/\s+/g, " ").toUpperCase();
        const vi = msStringToString(v[i]).trim().replace(/\s+/g, " ").toUpperCase();
        if (vi.indexOf(ai) < 0) {
            return false;
        }
    }
    return true;
}

export default mSSingleSubstringListMatch;
