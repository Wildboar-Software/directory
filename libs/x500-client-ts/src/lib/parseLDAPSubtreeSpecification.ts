import { ObjectIdentifier, type OBJECT_IDENTIFIER } from "@wildboar/asn1";
import { lexSubtreeSpec, type ParsedRefinement } from "@wildboar/ldap";
import {
    SubtreeSpecification,
    type DistinguishedName,
    type Refinement,
} from "@wildboar/x500/InformationFramework";

/**
 * Bind the upstream RFC 3672 parser to an application's directory schema.
 * The LDAP package's ASN.1 decoder only supports built-in DN attribute types.
 */
export function parseLDAPSubtreeSpecification (
    text: string,
    parseDN: (text: string) => DistinguishedName,
    resolveObjectClass: (name: string) => OBJECT_IDENTIFIER | undefined,
): SubtreeSpecification {
    function resolveRefinement (refinement: ParsedRefinement): Refinement {
        if ("item" in refinement) {
            const name = refinement.item;
            const item = /^\d/.test(name)
                ? ObjectIdentifier.fromString(name)
                : resolveObjectClass(name);
            if (!item) {
                throw new Error(`Unknown object class in subtree refinement: ${name}`);
            }
            return { item };
        }
        if ("and" in refinement) return { and: refinement.and.map(resolveRefinement) };
        if ("or" in refinement) return { or: refinement.or.map(resolveRefinement) };
        return { not: resolveRefinement(refinement.not) };
    }

    const spec = lexSubtreeSpec(text);
    return new SubtreeSpecification(
        spec.base === undefined ? undefined : parseDN(spec.base),
        spec.specificExclusions?.map((exclusion) => "chopBefore" in exclusion
            ? { chopBefore: parseDN(exclusion.chopBefore) }
            : { chopAfter: parseDN(exclusion.chopAfter) }),
        spec.minimum,
        spec.maximum,
        spec.specificationFilter && resolveRefinement(spec.specificationFilter),
    );
}
