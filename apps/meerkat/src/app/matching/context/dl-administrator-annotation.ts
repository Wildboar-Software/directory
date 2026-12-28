import type { ContextMatcher } from "@wildboar/x500";
import { ASN1TagClass, ASN1UniversalType } from "@wildboar/asn1";

export
const evaluateDLAdministratorAnnotationContext: ContextMatcher = (assertion, values) => {
    if (assertion.tagClass !== ASN1TagClass.universal) {
        return false;
    }
    const a = assertion.tagNumber === ASN1UniversalType.bmpString
        ? assertion.bmpString
        : assertion.universalString;
    for (const value of values) {
        if (value.tagClass !== ASN1TagClass.universal) {
            continue;
        }
        const v = value.tagNumber === ASN1UniversalType.bmpString
            ? value.bmpString
            : value.universalString;
        if (v.includes(a)) {
            return true;
        }
    }
    return false;
};

export default evaluateDLAdministratorAnnotationContext;
