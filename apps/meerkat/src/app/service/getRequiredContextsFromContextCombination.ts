import type { IndexableOID } from "../types/index.js";
import type { DotDelimitedOidString } from "@wildboar/asn1";
import type { ContextCombination } from "@wildboar/x500/ServiceAdministration";
import { getRequiredContextsFromContextCombination as getRequiredContextsFromContextCombinationV3 } from "@wildboar/x500";

/**
 * @summary Extract the required context types from a context combination
 * @description
 *
 * This function extracts the required context types from a given context
 * combination and adds the string-form object identifiers for those context
 * types to the `ret` set.
 *
 * @param combo The context combination from which to extract required contexts
 * @param non_negated {Boolean} Whether this iteration is being called from a negated
 *  filter item
 * @param ret The set of object identifiers of context types that were found
 *  to be required
 * @returns Nothing. This function modifies `ret` by reference.
 *
 * @function
 */
export
function getRequiredContextsFromContextCombination(
    combo: ContextCombination,
    non_negated: boolean,
    ret: Set<IndexableOID>,
): void {
    getRequiredContextsFromContextCombinationV3(
        combo,
        non_negated,
        ret as Set<DotDelimitedOidString>,
    );
}
