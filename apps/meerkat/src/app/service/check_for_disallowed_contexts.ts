import type { Context, IndexableOID } from "../types/index.js";
import type { DotDelimitedOidString } from "@wildboar/asn1";
import type { Filter } from "@wildboar/x500/DirectoryAbstractService";
import type { ContextProfile } from "@wildboar/x500/ServiceAdministration";
import { checkForDisallowedContexts } from "@wildboar/x500";

/**
 * @summary Identify any disallowed context types in a search filter
 * @description
 *
 * This function recurses into a search filter and identifies prohibited
 * context types, thereby implementing step 5 of the procedure described in
 * [ITU Recommendation X.511 (2019)](https://www.itu.int/rec/T-REC-X.511/en),
 * Section 15.1.
 *
 * The `profiles` argument provides a mapping by string-form attribute type
 * object identifiers to another mapping of string-form context types to context
 * profiles (as found in search rules). This data structure is used to
 * efficiently look up the rules that apply for a given attribute type's
 * context types.
 *
 * @param ctx The context object
 * @param filter The filter to be checked for disallowed contexts
 * @param profiles A mapping of attribute types to maps of context types to
 *  context profiles provided by the search rule
 * @param violating_context_types A mutable set of string-form object
 *  identifiers of context types that were present and prohibited
 * @returns Nothing. This function modifies `violating_context_types` by
 *  reference.
 *
 * @function
 */
export function check_for_disallowed_contexts(
    ctx: Context,
    filter: Filter,
    profiles: Map<IndexableOID, Map<IndexableOID, ContextProfile>>,
    violating_context_types: Set<IndexableOID>,
): void {
    void ctx;
    checkForDisallowedContexts(
        filter,
        profiles as Map<DotDelimitedOidString, Map<DotDelimitedOidString, ContextProfile>>,
        violating_context_types as Set<DotDelimitedOidString>,
    );
}
