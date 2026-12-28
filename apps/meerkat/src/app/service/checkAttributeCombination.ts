import type { AttributeCombination } from "@wildboar/x500/ServiceAdministration";
import type { Filter } from "@wildboar/x500/DirectoryAbstractService";
import { checkAttributeCombination as checkAttributeCombinationV3 } from "@wildboar/x500";

/**
 * @summary Check attribute combinations in a search filter
 * @description
 *
 * This function validates a search filter according to an
 * `attributeCombination` imposed by a governing search rule, thereby
 * implementing step 3 of the procedure defined in
 * [ITU Recommendation X.511 (2019)](https://www.itu.int/rec/T-REC-X.511/en),
 * Section 15.1. As combinations are violated, they are added to the
 * `violations` array, which the callee is expected to check once this function
 * returns.
 *
 * @param filter The search filter to be validated
 * @param combo The attribute combination permitted
 * @param non_negated Whether the current attribute combination is negated
 * @param violations A mutable array of violating combinations
 * @returns Nothing. This function modifies `violations` by reference.
 *
 * @function
 */
export
function checkAttributeCombination(
    filter: Filter,
    combo: AttributeCombination,
    non_negated: boolean,
    violations: AttributeCombination[],
): void {
    checkAttributeCombinationV3(filter, combo, non_negated, violations);
}
