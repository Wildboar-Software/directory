import type { Context } from "../../types/index.js";
import {
    DITContextUseDescription,
    dITContextUse,
} from "@wildboar/x500/SchemaAdministration";
import { attributeValueFromDB } from "../attributeValueFromDB.js";

/**
 * @summary Load an entry's DITContextUseDescriptions from the database
 * @description
 *
 * Loads an entry's DITContextUseDescriptions from the database
 *
 * @param ctx The context object
 * @param entryId The database ID of the entry whose
 *  `DITContextUseDescription` are to be read from the database.
 * @returns An array of the `DITContextUseDescription`s associated with the
 *  entry.
 *
 * @function
 * @async
 */
export
async function readDITContextUseDescriptions (
    ctx: Readonly<Context>,
    entryId: number,
): Promise<DITContextUseDescription[]> {
    const results = await ctx.db.attributeValue.findMany({
        where: {
            entry_id: entryId,
            type_oid: dITContextUse["&id"].toBytes(),
        },
        select: {
            tag_class: true,
            constructed: true,
            tag_number: true,
            content_octets: true,
        },
    });
    return results
        .map((result) => dITContextUse.decoderFor["&Type"]!(attributeValueFromDB(result)));
}

export default readDITContextUseDescriptions;
