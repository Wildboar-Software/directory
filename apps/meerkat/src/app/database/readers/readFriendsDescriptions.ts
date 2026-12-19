import type { Context } from "../../types/index.js";
import {
    FriendsDescription,
    friends,
} from "@wildboar/x500/SchemaAdministration";
import { attributeValueFromDB } from "../attributeValueFromDB.js";

/**
 * @summary Load an entry's FriendsDescription from the database
 * @description
 *
 * Loads an entry's FriendsDescription from the database
 *
 * @param ctx The context object
 * @param entryId The database ID of the entry whose
 *  `FriendsDescription` are to be read from the database.
 * @returns An array of the `FriendsDescription`s associated with the
 *  entry.
 *
 * @function
 * @async
 */
export
async function readFriendsDescriptions (
    ctx: Readonly<Context>,
    entryId: number,
): Promise<FriendsDescription[]> {
    const results = await ctx.db.attributeValue.findMany({
        where: {
            entry_id: entryId,
            type_oid: friends["&id"].toBytes(),
        },
        select: {
            tag_class: true,
            constructed: true,
            tag_number: true,
            content_octets: true,
        },
    });
    return results
        .map((result) => friends.decoderFor["&Type"]!(attributeValueFromDB(result)));
}

export default readFriendsDescriptions;
