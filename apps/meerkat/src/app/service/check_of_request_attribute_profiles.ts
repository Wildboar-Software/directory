import { Context } from "../types/index.js";
import {
    SearchRule
} from "@wildboar/x500/ServiceAdministration";
import { SearchArgumentData } from "@wildboar/x500/DirectoryAbstractService";
import {
    OBJECT_IDENTIFIER
} from "@wildboar/asn1";
import { FilterItem } from "@wildboar/x500/DirectoryAbstractService";
import { ContextAssertion } from "@wildboar/x500/InformationFramework";
import { ContextCombination } from "@wildboar/x500/ServiceAdministration";
import { AttributeType } from "@wildboar/x500/InformationFramework";
import {
    checkOfRequestAttributeProfiles,
    type ContextMatcher,
} from "@wildboar/x500";
import getAttributeParentTypes from "../x500/getAttributeParentTypes.js";
import getEqualityMatcherGetter from "../x500/getEqualityMatcherGetter.js";
import getSubstringsMatcherGetter from "../x500/getSubstringsMatcherGetter.js";

/**
 * The return type of `check_of_request_attribute_profile_in_filter()`. The
 * fields of this object take their names from the search service problems
 * defined in
 * [ITU Recommendation X.520 (2019)](https://www.itu.int/rec/T-REC-X.520/en),
 * Section 6.16.2.
 *
 * @see {@link check_of_request_attribute_profile_in_filter}
 */
export interface CheckRequestAttributeState {

    /**
     * The object identifier identifying the problem (if any) that is to
     * populate the `searchServiceProblem` notification attribute described in
     * [ITU Recommendation X.520 (2019)](https://www.itu.int/rec/T-REC-X.520/en),
     * Section 6.16.2.
     */
    serviceProblem?: OBJECT_IDENTIFIER,

    /**
     * Attribute types that did not assert specific values in filter items when
     * doing so was forbidden, such as when using a `contextsPresent` filter
     * item.
     */
    searchValuesRequired: AttributeType[],

    /**
     * The filter items that contain assertions of values that were not
     * permitted by the governing search rule.
     */
    invalidSearchValues: FilterItem[],

    /**
     * The attribute type that is lacking a context type that is required by
     * the governing search rule. The particular missing context types are
     * tracked in `missingSearchContexts`.
     */
    missingSearchContextAttr?: AttributeType,

    /**
     * The object identifiers of context types that were missing, yet required
     * by the governing search rule, in a filter item whose attribute type is
     * identified by `missingSearchContextAttr`.
     */
    missingSearchContexts: OBJECT_IDENTIFIER[],

    /**
     * The attribute type of a filter item that contained an invalid context
     * combination according to the governing search rule. The particular
     * combination violations are tracked in `contextComboViolations`.
     */
    contextComboViolationAttr?: AttributeType,

    /**
     * The list of context combinations that were violated for the filter item
     * whose attribute type is identified by `contextComboViolationAttr`.
     */
    contextComboViolations: ContextCombination[],

    /**
     * The attribute type of a filter item that contained context types that
     * were not permitted by the governing search rule. The particular offending
     * context types are tracked in `searchContextViolations`.
     */
    searchContextViolationsAttr?: AttributeType,

    /**
     * Context types that violated the governing search rule in a filter item
     * whose attribute type is identified by `searchContextViolationsAttr`.
     */
    searchContextViolations: OBJECT_IDENTIFIER[],

    /**
     * The attribute type of a filter item that contained context assertions
     * that contained a prohibited assertion value. The particular offending
     * context assertions are tracked in `searchContextValueViolations`.
     */
    searchContextValueViolationAttr?: AttributeType,

    /**
     * Context values that violated the governing search rules in a filter item
     * whose attribute type is identified by `searchContextValueViolationAttr`.
     */
    searchContextValueViolations: ContextAssertion[],

}

/**
 * @summary Validate a search filter against input attribute type profiles
 * @description
 *
 * This function validates filter items within a search filter according to
 * `inputAttributeTypes` present in the governing search rule, as described by
 * the procedure defined in
 * [ITU Recommendation X.511 (2019)](https://www.itu.int/rec/T-REC-X.511/en),
 * Section 15.2.
 *
 * @param ctx The context object
 * @param search The unsigned search argument data
 * @param rule The governing search rule
 * @returns A tuple containing the step on which validation failed (or 0 if
 *  none) and the internal function state, in that order.
 *
 * @function
 * @see {@link CheckRequestAttributeState}
 */
export function check_of_request_attribute_profiles(
    ctx: Context,
    search: SearchArgumentData,
    rule: SearchRule): [number, CheckRequestAttributeState] {
    return checkOfRequestAttributeProfiles(
        search,
        rule,
        (attributeType) => getAttributeParentTypes(ctx, attributeType),
        getEqualityMatcherGetter(ctx),
        (contextType): ContextMatcher | undefined => {
            return ctx.contextTypes.get(contextType.toString())?.matcher;
        },
        getSubstringsMatcherGetter(ctx),
    );
}
