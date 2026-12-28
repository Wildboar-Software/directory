import { Context, IndexableOID } from "../types/index.js";
import {
    SearchRule,
} from "@wildboar/x500/ServiceAdministration";
import { SearchArgumentData } from "@wildboar/x500/DirectoryAbstractService";
import { AttributeCombination } from "@wildboar/x500/ServiceAdministration";
import { FilterItem } from "@wildboar/x500/DirectoryAbstractService";
import type { AttributeType } from "@wildboar/x500/InformationFramework";
import { generalCheckOfSearchFilter } from "@wildboar/x500";
import getAttributeParentTypes from "../x500/getAttributeParentTypes.js";

/**
 * The internal state of `general_check_of_search_filter()`.
 * The properties of this interface take their names from the notification
 * attribute types defined in
 * [ITU Recommendation X.520 (2019)](https://www.itu.int/rec/T-REC-X.520/en).
 *
 * @see {@link general_check_of_search_filter}
 */
export interface SearchRuleGeneralCheckState {

    /**
     * Attribute types that were not permitted by the `inputAttributeTypes`
     * component of the governing search rule.
     */
    searchAttributeViolations: AttributeType[],

    /**
     * Attribute types that were only present negated.
     */
    attributeNegationViolations: AttributeType[],

    /**
     * Attributes that were required by the governing search rule, but not
     * provided in the search filter.
     */
    missingSearchAttributes: AttributeType[],

    /**
     * Attribute combinations that were violated by the search filter.
     */
    searchAttributeCombinationViolations: AttributeCombination[],

    /**
     * Filter items that contained value assertions that were not permitted by
     * the governing search rule.
     */
    searchValuesDisallowed: FilterItem[],

    /**
     * A set of string-form context type object identifiers that were not
     * permitted, but present in the search filter.
     */
    searchContextViolations: Set<IndexableOID>,

}

/**
 * @summary The "General check of search filter" procedure described in X.511
 * @description
 *
 * This function is an implementation of the procedure described in
 * [ITU Recommendation X.511 (2019)](https://www.itu.int/rec/T-REC-X.511/en),
 * Section 15.1.
 *
 * @param ctx The context object
 * @param search The unsigned search argument data
 * @param rule The governing search rule
 * @returns A tuple containing the step this function failed on, followed by the
 *  function's internal state, in that order. The first value will be 0 if no
 *  steps failed.
 *
 * @function
 * @see {@link SearchRuleGeneralCheckState}
 */
export function general_check_of_search_filter(
    ctx: Context,
    search: SearchArgumentData,
    rule: SearchRule): [number, SearchRuleGeneralCheckState] {
    return generalCheckOfSearchFilter(
        search,
        rule,
        (oid) => getAttributeParentTypes(ctx, oid),
    );
}
