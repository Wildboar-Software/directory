import type { Context, Value } from "../types/index.js";
import { ObjectIdentifier, BERElement } from "@wildboar/asn1";
import groupByOID from "../utils/groupByOID.js";
import {
    Context as X500Context,
} from "@wildboar/x500/InformationFramework";
import { attributeValueFromDB, DBAttributeValue } from "../database/attributeValueFromDB.js";

/**
 * @summary Converts a value from the database into an in-memory value
 * @param ctx The context object
 * @param attr The attribute to be read
 *
 * @function
 * @async
 */
export
function attributeFromDatabaseAttribute (
    ctx: Context,
    attr: { type_oid: Uint8Array, ContextValue?: { type: string; ber: Uint8Array; fallback: boolean; }[] } & DBAttributeValue,
): Value {
    const value = attributeValueFromDB(attr);
    const contexts = groupByOID(attr.ContextValue ?? [], (cv) => cv.type);
    return {
        type: ObjectIdentifier.fromBytesUnsafe(attr.type_oid),
        value,
        contexts: Object.entries(contexts)
            .map(([ key, value ]) => new X500Context(
                ObjectIdentifier.fromString(key),
                value.map((v) => {
                    const el = new BERElement();
                    if (el.fromBytes(v.ber, true) !== (v.ber).length) {
                        throw new Error(ctx.i18n.t("err:trailing_data_after_asn1_element"));
                    }
                    return el;
                }),
                // Yes this is fine. ITU-T X.501 requires there to be only one
                // context of each context type, which means only one fallback
                // value is legitimate for a context.
                value[0].fallback,
            )),
    };
}

export default attributeFromDatabaseAttribute;
