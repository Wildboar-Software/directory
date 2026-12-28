import type { IndexableOID } from "../types/index.js";
import type { DotDelimitedOidString } from "@wildboar/asn1";
import type { Filter } from "@wildboar/x500/DirectoryAbstractService";
import type { FilterItem } from "@wildboar/x500/DirectoryAbstractService";
import { checkForDisallowedSearchValues } from "@wildboar/x500";

/**
 * @summary Check a filter for filter items that assert values when prohibited
 * @description
 *
 * This function implements step 4 of the procedure described in
 * [ITU Recommendation X.511 (2019)](https://www.itu.int/rec/T-REC-X.511/en),
 * Section 15.1.
 *
 * This function recurses into a search filter to identify filter items that
 * assert values when all value assertions are prohibited for a given attribute
 * type per the governing search rule. (This is indicated in a search rule by
 * an input attribute type using an empty `selectedValues`.)
 *
 * @param filter The search filter to be checked
 * @param disallowed A mapping of string-form attribute type object identifiers
 *  to whether the `contexts` component of the request attribute type was
 *  present in the search rule.
 * @param violations The filter items that have violated the search rule
 * @returns Nothing. This function pushes filter items to `violations` by
 *  reference.
 *
 * @function
 */
export function check_for_disallowed_search_values(
    filter: Filter,
    context_use_by_attr_type: Map<IndexableOID, boolean>,
    violations: FilterItem[],
    recursion_ttl: number = 10,
): void {
    checkForDisallowedSearchValues(
        filter,
        context_use_by_attr_type as Map<DotDelimitedOidString, boolean>,
        violations,
        recursion_ttl,
    );
}
