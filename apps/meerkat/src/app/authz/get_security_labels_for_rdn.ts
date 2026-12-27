import { Context, MistypedArgumentError, Value } from "../types/index.js";
import { attributeValueSecurityLabelContext } from "@wildboar/x500/EnhancedSecurity";
import { RelativeDistinguishedName } from "@wildboar/pki-stub";
import { attributeValueFromDB } from "../database/attributeValueFromDB.js";
import {
    SignedSecurityLabel,
    _decode_SignedSecurityLabel,
} from "@wildboar/x500/EnhancedSecurity";
import {
    Context as X500Context,
} from "@wildboar/x500/InformationFramework";
import { groupByOID } from "@wildboar/x500";
import getNamingMatcherGetter from "../x500/getNamingMatcherGetter.js";
import { BERElement, ObjectIdentifier } from "@wildboar/asn1";

const AVSLC: string = attributeValueSecurityLabelContext["&id"].toString();

/**
 * @summary Get the security labels associated with the RDN values
 * @description
 *
 * This function gets the security labels associated with the distinguished
 * attribute values of the relative distinguished name. This is for Meerkat DSA
 * to evaluate the ability to discover an entry under Rule-Based Access Control
 * (RBAC).
 *
 * @param ctx The context object
 * @param rdn The RDN whose security labels are to be returned
 * @returns The attribute types and values along with security labels, if any
 *
 * @async
 * @function
 */
export
async function get_security_labels_for_rdn (
    ctx: Context,
    rdn: RelativeDistinguishedName,
): Promise<[ Value, SignedSecurityLabel[] ][]> {
    const rdnValuesWithContexts = await ctx.db.attributeValue.findMany({
        where: {
            type_oid: {
                in: rdn.map((atav) => atav.type_.toBytes()),
            },
        },
        select: {
            type_oid: true,
            tag_class: true,
            tag_number: true,
            constructed: true,
            content_octets: true,
            ContextValue: {
                select: {
                    type: true,
                    tag_class: true,
                    tag_number: true,
                    constructed: true,
                    ber: true,
                    fallback: true,
                },
            },
        },
    });
    const atavsByType = groupByOID(rdn, (atav) => atav.type_);
    const namingMatcher = getNamingMatcherGetter(ctx, false);
    const ret: [ Value, SignedSecurityLabel[] ][] = [];
    for (const dbval of rdnValuesWithContexts) {
        if (dbval.ContextValue.length === 0) {
            continue;
        }
        const secLabelContexts = dbval.ContextValue.filter((cv) => (cv.type === AVSLC));
        if (secLabelContexts.length === 0) {
            continue;
        }
        const type = ObjectIdentifier.fromBytesUnsafe(dbval.type_oid);
        const type_str = type.toString();
        const value = attributeValueFromDB(dbval);
        const atavs = atavsByType.get(type_str)!;
        if (atavs.length > 1) {
            throw new MistypedArgumentError();
        }
        const atav = atavs[0];
        if (atav && namingMatcher(type)?.(value, atav.value)) {
            // If this value is the one that's in the RDN, we return it with
            // its security labels.
            const labels = secLabelContexts.map((c) => {
                const el = new BERElement();
                if (el.fromBytes(c.ber, true) !== (c.ber).length) {
                    throw new Error(ctx.i18n.t("err:trailing_data_after_asn1_element"));
                }
                return _decode_SignedSecurityLabel(el);
            });
            const groupedContexts = Map.groupBy(dbval.ContextValue, (c) => c.type);
            const contexts = Array.from(groupedContexts.entries())
                .map(([ type_str, c ]) => {
                    return new X500Context(
                        ObjectIdentifier.fromString(type_str),
                        c.map((cv) => {
                            const el = new BERElement();
                            if (el.fromBytes(cv.ber, true) !== (cv.ber).length) {
                                throw new Error(ctx.i18n.t("err:trailing_data_after_asn1_element"));
                            }
                            return el;
                        }),
                        c[0]?.fallback,
                    );
                });
            ret.push([ {
                type: atav.type_,
                value: atav.value,
                contexts,
            }, labels ]);
            atavsByType.delete(type_str);
        }
    }
    return ret;
}

export default get_security_labels_for_rdn;
