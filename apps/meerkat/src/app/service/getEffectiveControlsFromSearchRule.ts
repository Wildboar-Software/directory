import type {
    SearchRule,
} from "@wildboar/x500/ServiceAdministration";
import {
    HierarchySelections,
    SearchControlOptions,
    ServiceControlOptions,
} from "@wildboar/x500/DirectoryAbstractService";
import {
    getEffectiveControlsFromSearchRule as getEffectiveControlsFromSearchRuleV3,
} from "@wildboar/x500";

export
interface EffectiveControls {
    service: ServiceControlOptions;
    search: SearchControlOptions;
    hs: HierarchySelections;
}

/**
 * @summary Get the effective controls from a search rule
 * @description
 *
 * This function determines the effective controls based on the user-supplied
 * controls and an applicable search rule.
 *
 * @param rule The search rule to get the effective controls from
 * @param user_hs The user's hierarchy selections
 * @param user_search_opts The user's search options
 * @param user_service_opts The user's service options
 * @returns The effective controls
 *
 * @function
 */
export
function getEffectiveControlsFromSearchRule (
    rule: SearchRule,
    user_hs?: HierarchySelections,
    user_search_opts?: SearchControlOptions,
    user_service_opts?: ServiceControlOptions,
): EffectiveControls {
    return getEffectiveControlsFromSearchRuleV3(
        rule,
        user_hs,
        user_search_opts,
        user_service_opts,
    );
}
