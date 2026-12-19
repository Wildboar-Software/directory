import type { Context } from "../../types/index.js";
import {
    DITContentRuleDescription,
    dITContentRules,
} from "@wildboar/x500/SchemaAdministration";
import { attributeValueFromDB } from "../attributeValueFromDB.js";

/**
 * @summary Load an entry's DITContentRuleDescriptions from the database
 * @description
 *
 * Loads an entry's DITContentRuleDescriptions from the database
 *
 * @param ctx The context object
 * @param entryId The database ID of the entry whose
 *  `DITContentRuleDescription` are to be read from the database.
 * @returns An array of the `DITContentRuleDescription`s associated with the
 *  entry.
 *
 * @function
 * @async
 */
export
async function readDITContentRuleDescriptions (
    ctx: Readonly<Context>,
    entryId: number,
): Promise<DITContentRuleDescription[]> {
    const results = await ctx.db.attributeValue.findMany({
        where: {
            entry_id: entryId,
            type_oid: dITContentRules["&id"].toBytes(),
        },
        select: {
            tag_class: true,
            constructed: true,
            tag_number: true,
            content_octets: true,
        },
    });
    return results
        .map((result) => dITContentRules.decoderFor["&Type"]!(attributeValueFromDB(result)));
}

export default readDITContentRuleDescriptions;
