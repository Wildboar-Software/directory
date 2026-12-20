import type {
    Context,
    Vertex,
    Value,
    PendingUpdates,
    AttributeTypeDatabaseDriver,
    SpecialAttributeDatabaseReader,
    SpecialAttributeDatabaseEditor,
    SpecialAttributeDatabaseRemover,
    SpecialAttributeCounter,
    SpecialAttributeDetector,
    SpecialAttributeValueDetector,
} from "../../types/index.js";
import { DER } from "@wildboar/asn1/functional";
import { dITStructureRules } from "@wildboar/x500/SchemaAdministration";
import { subschema } from "@wildboar/x500/SchemaAdministration";
import { directoryStringToString } from "@wildboar/x500";

const SUBSCHEMA: string = subschema["&id"].toString();

export
const readValues: SpecialAttributeDatabaseReader = async (
    ctx: Readonly<Context>,
    vertex: Vertex,
): Promise<Value[]> => {
    if (!vertex.dse.subentry || !vertex.dse.objectClass.has(SUBSCHEMA)) {
        return [];
    }
    return vertex.dse.subentry.ditStructureRules?.map((dsr) => ({
        type: dITStructureRules["&id"],
        value: dITStructureRules.encoderFor["&Type"]!(dsr, DER),
    })) ?? [];
};

export
const addValue: SpecialAttributeDatabaseEditor = async (
    ctx: Readonly<Context>,
    vertex: Vertex,
    value: Value,
    pendingUpdates: PendingUpdates,
): Promise<void> => {
    const decoded = dITStructureRules.decoderFor["&Type"]!(value.value);
    pendingUpdates.otherWrites.push(ctx.db.dITStructureRule.upsert({
        where: {
            entry_id_ruleIdentifier: {
                entry_id: vertex.dse.id,
                ruleIdentifier: Number(decoded.ruleIdentifier),
            },
        },
        create: {
            entry_id: vertex.dse.id,
            ruleIdentifier: Number(decoded.ruleIdentifier),
            nameForm: decoded.nameForm.toString(),
            superiorStructureRules: decoded.superiorStructureRules
                ?.map((ssr) => ssr.toString())
                .join(" ") ?? null,
            name: decoded.name
                ? decoded.name
                    .map(directoryStringToString)
                    .map((str) => str.replace(/\|/g, ""))
                    .join("|")
                : null,
            description: decoded.description
                ? directoryStringToString(decoded.description)
                : undefined,
            obsolete: decoded.obsolete,
        },
        update: {
            nameForm: decoded.nameForm.toString(),
            superiorStructureRules: decoded.superiorStructureRules
                ?.map((ssr) => ssr.toString())
                .join(" ") ?? null,
            name: decoded.name
                ? decoded.name
                    .map(directoryStringToString)
                    .map((str) => str.replace(/\|/g, ""))
                    .join("|")
                : null,
            description: decoded.description
                ? directoryStringToString(decoded.description)
                : undefined,
            obsolete: decoded.obsolete,
        },
        select: { id: true }, // UNNECESSARY See: https://github.com/prisma/prisma/issues/6252
    }));
    if (vertex.dse.subentry) {
        if (vertex.dse.subentry.ditStructureRules) {
            vertex.dse.subentry.ditStructureRules.push(decoded);
        } else {
            vertex.dse.subentry.ditStructureRules = [ decoded ];
        }
    }
};

export
const removeValue: SpecialAttributeDatabaseEditor = async (
    ctx: Readonly<Context>,
    vertex: Vertex,
    value: Value,
    pendingUpdates: PendingUpdates,
): Promise<void> => {
    const decoded = dITStructureRules.decoderFor["&Type"]!(value.value);
    pendingUpdates.otherWrites.push(ctx.db.dITStructureRule.delete({
        where: {
            entry_id_ruleIdentifier: {
                entry_id: vertex.dse.id,
                ruleIdentifier: Number(decoded.ruleIdentifier),
            },
        },
    }));
};

export
const removeAttribute: SpecialAttributeDatabaseRemover = async (
    ctx: Readonly<Context>,
    vertex: Vertex,
    pendingUpdates: PendingUpdates,
): Promise<void> => {
    pendingUpdates.otherWrites.push(ctx.db.dITStructureRule.deleteMany({
        where: {
            entry_id: vertex.dse.id,
        },
    }));
};

export
const countValues: SpecialAttributeCounter = async (
    ctx: Readonly<Context>,
    vertex: Vertex,
): Promise<number> => {
    return ctx.db.dITStructureRule.count({
        where: {
            entry_id: vertex.dse.id,
        },
    });
};

export
const isPresent: SpecialAttributeDetector = async (
    ctx: Readonly<Context>,
    vertex: Vertex,
): Promise<boolean> => {
    return !!(await ctx.db.dITStructureRule.findFirst({
        where: {
            entry_id: vertex.dse.id,
        },
        select: {
            id: true,
        },
    }));
};

export
const hasValue: SpecialAttributeValueDetector = async (
    ctx: Readonly<Context>,
    vertex: Vertex,
    value: Value,
): Promise<boolean> => {
    const decoded = dITStructureRules.decoderFor["&Type"]!(value.value);
    return !!(await ctx.db.dITStructureRule.findFirst({
        where: {
            entry_id: vertex.dse.id,
            ruleIdentifier: Number(decoded.ruleIdentifier),
        },
        select: {
            id: true,
        },
    }));
};

export
const driver: AttributeTypeDatabaseDriver = {
    readValues,
    addValue,
    removeValue,
    removeAttribute,
    countValues,
    isPresent,
    hasValue,
};

export default driver;
