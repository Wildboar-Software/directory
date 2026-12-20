import type { Context, Vertex } from "../types/index.js";
import type { DITStructureRuleDescription } from "@wildboar/x500/SchemaAdministration";
import { checkNameForm } from "@wildboar/x500";

/**
 * @summary Determine the governing structure rule of a subschema administrative point
 * @description
 *
 * Determines which of the DIT structure rules defined in a subschema subentry
 * governs the subschema administrative point itself. Only non-obsolete rules
 * having no superior structure rules whose (non-obsolete) name form names the
 * structural object class of the administrative point and is satisfied by its
 * RDN are applicable. If the administrative point's current governing structure
 * rule is still applicable, it is retained.
 *
 * @param ctx The context object
 * @param adminPoint The subschema administrative point
 * @param structureRules The DIT structure rules of its subschema subentry
 * @returns The rule identifier of the governing structure rule, or `undefined`
 *  if no structure rule applies to the administrative point
 *
 * @function
 */
export
function getSubschemaAdminPointGSR (
    ctx: Readonly<Context>,
    adminPoint: Vertex,
    structureRules: DITStructureRuleDescription[],
): number | undefined {
    const soc = adminPoint.dse.structuralObjectClass;
    if (!soc) {
        return undefined;
    }
    const applicableRuleIds: number[] = structureRules
        .filter((rule) => {
            if (rule.obsolete || rule.superiorStructureRules?.length) {
                return false;
            }
            const nf = ctx.nameForms.get(rule.nameForm.toString());
            return !!(
                nf
                && !nf.obsolete
                && nf.namedObjectClass.isEqualTo(soc)
                && checkNameForm(adminPoint.dse.rdn, nf.mandatoryAttributes, nf.optionalAttributes)
            );
        })
        .map((rule) => Number(rule.ruleIdentifier));
    const currentGSR = adminPoint.dse.governingStructureRule;
    if ((currentGSR !== undefined) && applicableRuleIds.includes(currentGSR)) {
        return currentGSR;
    }
    return applicableRuleIds[0];
}

/**
 * @summary Update the governing structure rule of a subschema administrative point
 * @description
 *
 * Recalculates the governing structure rule of a subschema administrative
 * point from the DIT structure rules of its subschema subentry, and, if it
 * changed, saves it in the database and in memory.
 *
 * This does not recursively recalculate the governing structure rules of the
 * entries within the subschema administrative area.
 *
 * @param ctx The context object
 * @param adminPoint The subschema administrative point
 * @param structureRules The DIT structure rules of its subschema subentry
 * @returns Whether the governing structure rule changed
 *
 * @function
 * @async
 */
export
async function updateSubschemaAdminPointGSR (
    ctx: Context,
    adminPoint: Vertex,
    structureRules: DITStructureRuleDescription[],
): Promise<boolean> {
    const oldGSR = adminPoint.dse.governingStructureRule;
    const newGSR = getSubschemaAdminPointGSR(ctx, adminPoint, structureRules);
    if (newGSR === oldGSR) {
        return false;
    }
    await ctx.db.entry.update({
        where: {
            id: adminPoint.dse.id,
        },
        data: {
            governingStructureRule: newGSR ?? null,
        },
        select: { id: true }, // UNNECESSARY See: https://github.com/prisma/prisma/issues/6252
    });
    adminPoint.dse.governingStructureRule = newGSR;
    if (oldGSR === undefined) {
        // The GSR is just getting set for the first time, which is no cause for alarm.
        ctx.log.debug(ctx.i18n.t("log:admpoint_gsr_recalculated", {
            uuid: adminPoint.dse.uuid,
        }));
    } else {
        ctx.log.warn(ctx.i18n.t("log:admpoint_gsr_recalculated", {
            uuid: adminPoint.dse.uuid,
        }));
        ctx.log.warn(ctx.i18n.t("log:admpoint_gsr_recalculated", {
            context: "hint",
        }));
    }
    return true;
}

export default updateSubschemaAdminPointGSR;
