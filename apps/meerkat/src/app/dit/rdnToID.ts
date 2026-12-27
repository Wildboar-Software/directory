import type { Context } from "../types/index.js";
import { ASN1Construction, OBJECT_IDENTIFIER } from "@wildboar/asn1";
import { compareRelativeDistinguishedName } from "@wildboar/dn";
import type {
    RelativeDistinguishedName as RDN,
} from "@wildboar/x500/InformationFramework";
import { getEntryExistsFilter } from "../database/entryExistsFilter.js";
import { distinguishedValueFromDB } from "../database/getRDNFromEntryId.js";
import getEqualityNormalizer from "../x500/getEqualityNormalizer.js";
import getNamingMatcherGetter from "../x500/getNamingMatcherGetter.js";
import type { EntryWhereInput } from "../generated/models/Entry.js";
import listSubordinates from "./listSubordinates.js";

/**
 * @summary Determine the database ID of a subordinate by its RDN
 * @description
 *
 * This function takes an immediate superior DSE's database ID and a
 * sought-after relative distinguished name (RDN) and returns a database ID of
 * a subordinate whose RDN matched that which was supplied, if one exists, or
 * `undefined` if none matched.
 *
 * @param ctx The context object
 * @param superior_id The database ID of the immediately superior entry
 * @param rdn The sought-after relative distinguished name (RDN)
 * @returns The database ID of the subordinate having that RDN, if it exists, or
 *  `undefined` otherwise.
 *
 * @function
 * @async
 */
export
async function rdnToID (
    ctx: Context,
    superior_id: number,
    rdn: RDN,
): Promise<number | undefined> {
    const NORMALIZER_GETTER = getEqualityNormalizer(ctx);
    let use_normalized_rdn_search: boolean = true;
    const atav_strs: [type: OBJECT_IDENTIFIER, value: string][] = [];
    for (const atav of rdn) {
        const normalized_value: string | undefined = NORMALIZER_GETTER(atav.type_)?.(ctx, atav.value);
        if (!normalized_value) {
            use_normalized_rdn_search = false;
            break;
        }
        atav_strs.push([ atav.type_, normalized_value ]);
    }
    const exactMatch = await ctx.db.entry.findFirst({
        where: use_normalized_rdn_search
            ? {
                immediate_superior_id: superior_id,
                ...getEntryExistsFilter(),
                AND: atav_strs.map(([ type_, str ]): EntryWhereInput => ({
                    RDN: {
                        some: {
                            type_oid: type_.toBytes(),
                            normalized_str: str,
                        },
                    },
                })),
            }
            : {
                immediate_superior_id: superior_id,
                ...getEntryExistsFilter(),
                AND: rdn.map((atav) => ({
                    RDN: {
                        some: {
                            type_oid: atav.type_.toBytes(),
                            tag_class: atav.value.tagClass,
                            constructed: (atav.value.construction === ASN1Construction.constructed),
                            tag_number: atav.value.tagNumber,
                            content_octets: atav.value.value as Uint8Array<ArrayBuffer>,
                        },
                    },
                })),
            },
        select: {
            id: true,
            RDN: {
                select: {
                    type_oid: true,
                    tag_class: true,
                    constructed: true,
                    tag_number: true,
                    content_octets: true,
                },
            },
        },
        orderBy: {
            id: "desc", // Theory: newer IDs are more likely to be queried.
        },
    });
    const getMatcher = getNamingMatcherGetter(ctx);
    const matches = (entry: NonNullable<typeof exactMatch>) =>
        compareRelativeDistinguishedName(rdn, entry.RDN.map(distinguishedValueFromDB), getMatcher) === true;
    if (exactMatch && matches(exactMatch)) {
        return exactMatch.id;
    }

    // The stored keys are only a fast path; some equivalent names have
    // different keys, and different names can have the same key.
    const where: EntryWhereInput = {
        AND: rdn.map(({ type_ }) => ({ RDN: { some: { type_oid: type_.toBytes() } } })),
    };
    let cursor: number | undefined;
    while (true) {
        const batch = await listSubordinates(ctx, superior_id, ctx.config.entriesPerSubordinatesPage, undefined, cursor, where);
        const match = batch.find(matches);
        if (match || !batch.length) {
            return match?.id;
        }
        cursor = batch[batch.length - 1].id;
    }
}

export default rdnToID;
