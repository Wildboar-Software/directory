import type { IndexableOID } from "../types/index.js";
import type { DotDelimitedOidString } from "@wildboar/asn1";
import type { ContextAssertion } from "@wildboar/x500/InformationFramework";
import type { ContextCombination } from "@wildboar/x500/ServiceAdministration";
import { checkContextCombination as checkContextCombinationV3 } from "@wildboar/x500";

/**
 * @summary Validate context combinations
 * @description
 *
 * This function checks that context assertions are all present in a valid
 * combination. This is used to implememnt step 4 of the procedure defined in
 * [ITU Recommendation X.511 (2019)](https://www.itu.int/rec/T-REC-X.511/en),
 * Section 15.2.
 *
 * @param contexts A mapping of string-form context type object identifiers to
 *  their context assertions
 * @param combo The constraining context combination
 * @param violations context combinations that have been violated
 * @returns Nothing. This function modifies `violations` by reference, adding
 *  offending context combinations as they are encountered.
 *
 * @function
 */
export
function checkContextCombination(
    contexts: Map<IndexableOID, ContextAssertion>,
    combo: ContextCombination,
    violations: ContextCombination[],
): void {
    checkContextCombinationV3(
        contexts as Map<DotDelimitedOidString, ContextAssertion>,
        combo,
        violations,
    );
}
