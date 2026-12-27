import type { Context } from "../types/index.js";
import { ASN1Construction, BERElement } from "@wildboar/asn1";
import type {
    RelativeDistinguishedName as RDN,
} from "@wildboar/x500/InformationFramework";
import {
    AttributeTypeAndValue,
} from "@wildboar/x500/InformationFramework";

type StoredDistinguishedValue = {
    type_oid: Uint8Array<ArrayBuffer>;
    tag_class: number;
    constructed: boolean;
    tag_number: number;
    content_octets: Uint8Array<ArrayBuffer>;
};

export function distinguishedValueFromDB(atav: StoredDistinguishedValue): AttributeTypeAndValue {
    const type = new BERElement();
    type.value = atav.type_oid;
    const value = new BERElement(
        atav.tag_class,
        atav.constructed ? ASN1Construction.constructed : ASN1Construction.primitive,
        atav.tag_number,
    );
    value.value = atav.content_octets;
    return new AttributeTypeAndValue(type.objectIdentifier, value);
}

/**
 * @summary Get the relative distinguished name (RDN) of a DSE
 * @description
 *
 * This function retrieves the relative distinguished name of a DSE from the
 * database, converting it to the strongly-typed `RDN` from the `@wildboar/x500`
 * NPM package.
 *
 * @param ctx The context object
 * @param id The database ID of the entry to be queried
 * @returns The relative distinguished name of the entry
 *
 * @function
 * @async
 */
export
async function getRDNFromEntryId (ctx: Context, id: number): Promise<RDN> {
    return (await ctx.db.distinguishedValue.findMany({
        where: {
            entry_id: id,
        },
        select: {
            type_oid: true,
            tag_class: true,
            constructed: true,
            tag_number: true,
            content_octets: true,
        },
        orderBy: { // So the RDNs appear in the order in which they were entered.
            // This prevents an undesirable scenario where some users might show
            // up as GN=Jonathan+SN=Wilbur or SN=Wilbur+GN=Jonathan.
            order_index: "asc",
        },
    })).map(distinguishedValueFromDB);
}

export default getRDNFromEntryId;
