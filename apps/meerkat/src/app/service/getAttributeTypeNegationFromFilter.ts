import type { IndexableOID } from "../types/index.js";
import type { DotDelimitedOidString } from "@wildboar/asn1";
import type { Filter } from "@wildboar/x500/DirectoryAbstractService";
import type { FilterItem } from "@wildboar/x500/DirectoryAbstractService";
import { getAttributeTypeNegationFromFilter as getAttributeTypeNegationFromFilterV3 } from "@wildboar/x500";

/**
 * @summary Extract the attribute type from a filter and whether it was present in a non-negated filter item.
 * @description
 *
 * This function modifies the parameter `ret` by reference, adding to its keys
 * the string-form object identifier of the attribute type it identifies in the
 * filter item, and setting the value to a boolean indicating whether such an
 * attribute is present in a non-negated fashion.
 *
 * The absence of an attribute type from the keys of `ret` indicates that this
 * attribute type was never present in the filter. If the value is set to
 * `false`, it means that the attribute type was only found in a negated filter
 * item so far, and if the value is set to `true`, it means that the attribute
 * type was found in a non-negated filter item at least once. This value will
 * only transition from `false` to `true` as the filter is explored by this
 * function.
 *
 * @param item The current filter item
 * @param non_negated {Boolean} Whether the current filter item is not negated
 * @param ret A mapping of string-form attribute type object identifiers to
 *  booleans indicating whether the type was present in any non-negated filter item.
 * @returns Nothing. This function modifies `ret` by reference.
 *
 * @function
 */
export
function getAttributeTypeNegationFromFilterItem(
    item: FilterItem,
    non_negated: boolean,
    ret: Map<IndexableOID, [boolean, boolean]>,
): void {
    getAttributeTypeNegationFromFilterV3(
        { item },
        non_negated,
        ret as Map<DotDelimitedOidString, [boolean, boolean]>,
    );
}

/**
 * @summary Gets each attribute type from a filter and whether it was only negated
 * @description
 *
 * This function populates a mapping of string-form attribute type object
 * identifiers (e.g. `2.5.4.3`) to a boolean indicating whether the given
 * attribute type was _ever_ present in the filter in a non-negated filter
 * item.
 *
 * @param filter The filter to analyze
 * @param non_negated Whether the current filter is non-negated
 * @param ret A mapping of string-form attribute type object identifiers to
 *  two booleans indicating whether the type was present in any non-negated
 *  filter item and whether the type was present in any negated filter item.
 * @returns Nothing. This function modifies `ret` by reference.
 *
 * @function
 * @see {@link getAttributeTypeNegationFromFilterItem} Which is called for individual filter items
 */
export
function getAttributeTypeNegationFromFilter(
    filter: Filter,
    non_negated: boolean,
    ret: Map<IndexableOID, [boolean, boolean]>,
): void {
    getAttributeTypeNegationFromFilterV3(
        filter,
        non_negated,
        ret as Map<DotDelimitedOidString, [boolean, boolean]>,
    );
}
