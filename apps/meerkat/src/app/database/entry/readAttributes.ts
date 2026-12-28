import type { Context, IndexableOID, Vertex } from "../../types/index.js";
import {
    Attribute,
    AttributeTypeAndValue,
} from "@wildboar/x500/InformationFramework";
import readValues, { ReadValuesOptions } from "./readValues.js";
import attributesFromValues from "../../x500/attributesFromValues.js";
import getAttributeSizeFilter from "../../x500/getAttributeSizeFilter.js";
import getEqualityMatcherGetter from "../../x500/getEqualityMatcherGetter.js";
import { getNamingRuleMatcherGetter } from "../../x500/getNamingMatcherGetter.js";
import { ContextProfile } from "@wildboar/x500/ServiceAdministration";
import { ResultAttribute } from "@wildboar/x500/ServiceAdministration";
import { ASN1Element, ObjectIdentifier } from "@wildboar/asn1";
import { Attribute_valuesWithContext_Item } from "@wildboar/pki-stub";
import { AttributeType } from "@wildboar/x500/InformationFramework";

export
interface ReadEntryAttributesReturn {
    userAttributes: Attribute[];
    operationalAttributes: Attribute[];
    collectiveAttributes: Attribute[];
    attValIncomplete: AttributeType[];
};

export
interface ReadAttributesOptions extends ReadValuesOptions {
    readonly attributeSizeLimit?: number;
}

function getAttributeMap (
    ctx: Context,
    outputTypes: Map<IndexableOID, ResultAttribute>,
): (attr: Attribute) => Attribute {
    return function (attr: Attribute): Attribute {
        const key = attr.type_.toString();
        const profile = outputTypes.get(key);
        if (!profile) {
             // This shouldn't happen, because it should have never been read from the DB.
            return new Attribute(attr.type_, []);
        }
        let values: ASN1Element[] = attr.values;
        let valuesWithContext: Attribute_valuesWithContext_Item[] | undefined = attr.valuesWithContext;
        if (profile.outputValues) {
            const matcher = getEqualityMatcherGetter(ctx)(attr.type_);
            if (!matcher) {
                return new Attribute(attr.type_, []); // No EMR defined for this type.
            }
            if ("selectedValues" in profile.outputValues) {
                values = [];
                valuesWithContext = [];
                const namingMatcher = getNamingRuleMatcherGetter(ctx);
                const selectedValues = profile.outputValues.selectedValues
                    .map((value) => new AttributeTypeAndValue(attr.type_, value));
                for (const value of attr.values) {
                    for (const sel_value of selectedValues) {
                        const matched = matcher(value, sel_value, namingMatcher);
                        if (matched) {
                            values.push(value);
                        }
                    }
                }
                for (const vwc of attr.valuesWithContext ?? []) {
                    for (const sel_value of selectedValues) {
                        const matched = matcher(vwc.value, sel_value, namingMatcher);
                        if (matched) {
                            valuesWithContext.push(vwc);
                        }
                    }
                }
            }
        }
        if (profile.contexts) {
            const contextProfilesByOID: Map<IndexableOID, ContextProfile> = new Map();
            for (const context of profile.contexts) {
                contextProfilesByOID.set(context.contextType.toString(), context);
            }
            const new_vwc: Attribute_valuesWithContext_Item[] = [];
            for (const vwc of valuesWithContext ?? []) {
                /* Context profiles with contextValue are handled before this
                function is called, by creating TypeAndContextAssertion values
                in `readValues()` and checking those assertions along with the
                user-supplied TACAs. This function just needs to filter out
                context types that are not permitted in the output. */
                const new_context_list = vwc.contextList
                    .filter((c) => contextProfilesByOID.has(c.contextType.toString()));
                if (new_context_list.length > 0) {
                    new_vwc.push(new Attribute_valuesWithContext_Item(
                        vwc.value,
                        new_context_list,
                    ));
                } else {
                    values.push(vwc.value);
                }
            }
            valuesWithContext = new_vwc;
        }
        return new Attribute(
            attr.type_,
            values,
            valuesWithContext,
        );
    };
}

/**
 * @summary Read the attributes of an entry
 * @description
 *
 * Reads the attributes of an entry, grouped into user attributes, operational
 * attributes, and collective attributes.
 *
 * When using output attribute types to filter the attributes, this deviates
 * slightly from the spec by not eliminating attributes that have no values.
 * This is because `readEntryInformation` uses empty attributes by converting
 * them to an `attributeType` info item in a returned entry.
 *
 * @param ctx The context object
 * @param vertex The DSE whose attributes are to be read
 * @param options Options
 * @returns The attributes, grouped into user attributes, operational attributes
 *  and collective attributes.
 *
 * @function
 * @async
 */
export
async function readAttributes (
    ctx: Context,
    vertex: Vertex,
    options?: ReadAttributesOptions,
): Promise<ReadEntryAttributesReturn> {
    const values = await readValues(ctx, vertex, options, true);
    const sizeLimit = options?.attributeSizeLimit;
    // Unfortunately, Prisma does not currently give us a way to limit values by length.
    let userAttributes = attributesFromValues(values.userValues);
    let operationalAttributes = attributesFromValues(values.operationalValues)
    let collectiveAttributes = attributesFromValues(values.collectiveValues)
    if (sizeLimit) {
        const sizeFilter = getAttributeSizeFilter(sizeLimit ?? Infinity);
        const filter = (attr: Attribute): boolean => {
            const filtered: boolean = sizeFilter(attr);
            if (filtered) {
                values.attValIncomplete.add(attr.type_.toString());
            }
            return filtered;
        };
        userAttributes = userAttributes.filter(filter);
        operationalAttributes = operationalAttributes.filter(filter);
        collectiveAttributes = collectiveAttributes.filter(filter);
    }

    const outputTypes = options?.outputAttributeTypes;
    if (outputTypes) {
        // DEVIATION: This deviates slightly from the spec by not eliminating
        // attributes that have no values. This is because readEntryInformation
        // uses empty attributes by converting them to attributeTypes.
        // I also just think it is better to return more information.
        const valueFilter = getAttributeMap(ctx, outputTypes);
        userAttributes = userAttributes.map(valueFilter);
        operationalAttributes = operationalAttributes.map(valueFilter);
        collectiveAttributes = collectiveAttributes.map(valueFilter);
    }

    return {
        userAttributes,
        operationalAttributes,
        collectiveAttributes,
        attValIncomplete: Array
            .from(values.attValIncomplete)
            .map(ObjectIdentifier.fromString),
    };
}

export default readAttributes;
