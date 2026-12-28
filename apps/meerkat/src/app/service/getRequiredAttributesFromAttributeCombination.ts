import { IndexableOID } from "../types/index.js";
import type { DotDelimitedOidString } from "@wildboar/asn1";
import { AttributeCombination } from "@wildboar/x500/ServiceAdministration";
import { getRequiredAttributesFromAttributeCombination as getRequiredAttributesFromAttributeCombinationV3 } from "@wildboar/x500";

/**
 * @summary Extract the required attribute types from a attribute combination
 * @description
 *
 * This function extracts the required attribute types from a given attribute
 * combination and adds the string-form object identifiers for those attribute
 * types to the `ret` set.
 *
 * @param combo The attribute combination from which to extract required
 *  attribute types
 * @param non_negated {Boolean} Whether this iteration is for a filter item that
 *  is not negated
 * @param ret The set of object identifiers of attribute types that were found
 *  to be required
 * @returns Nothing. This function modifies `ret` by reference.
 *
 * @function
 */
export
function getRequiredAttributesFromAttributeCombination(
    combo: AttributeCombination,
    non_negated: boolean,
    ret: Set<IndexableOID>,
): void {
    getRequiredAttributesFromAttributeCombinationV3(
        combo,
        non_negated,
        ret as Set<DotDelimitedOidString>,
    );
}
