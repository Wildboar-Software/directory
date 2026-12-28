import type { SearchRule } from "@wildboar/x500/ServiceAdministration";
import type { SearchArgumentData } from "@wildboar/x500/DirectoryAbstractService";
import type {
    HierarchySelections,
    SearchControlOptions,
    ServiceControlOptions,
} from "@wildboar/x500/DirectoryAbstractService";
import {
    checkOfControlsAndHierarchySelections,
    type CheckControlsAndHSReturn,
} from "@wildboar/x500";

export type { CheckControlsAndHSReturn };

/**
 * @summary Check permitted control options and hierarchy selections.
 * @description
 *
 * This function checks a search argument against the control options and
 * hierarchy selections permitted by a governing search rule, thereby
 * implementing the procedure defined in
 * [ITU Recommendation X.511 (2019)](https://www.itu.int/rec/T-REC-X.511/en),
 * Section 15.3. The step of the X.511 (2019), Section 15.3
 * procedure on which validation failed will be returned along with additional
 * information that can be used to construct notification attributes.
 *
 * @param search The unsigned search argument data
 * @param rule The governing search rule
 * @returns An object containing information about what specifically failed
 *  validation.
 *
 * @function
 * @see {@link CheckControlsAndHSReturn}
 */
export function check_of_controls_and_hierarchy_selections(
    search: SearchArgumentData,
    rule: SearchRule,
): CheckControlsAndHSReturn {
    return checkOfControlsAndHierarchySelections(
        rule,
        search.hierarchySelections,
        search.searchControlOptions,
        search.serviceControls?.options,
    );
}
