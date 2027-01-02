import type { Context, DSE, NameFormInfo, Vertex } from "../types/index.js";
import { ObjectIdentifier } from "@wildboar/asn1";
import { DER } from "@wildboar/asn1/functional";
import { AttributeTypeAndValue } from "@wildboar/x500/InformationFramework";
import { DITStructureRuleDescription } from "@wildboar/x500/SchemaAdministration";
import { organizationName } from "@wildboar/x500/SelectedAttributeTypes";
import { getSubschemaAdminPointGSR } from "./updateSubschemaAdminPointGSR.js";

const ORGANIZATION = ObjectIdentifier.fromString("2.5.6.4");
const COUNTRY = ObjectIdentifier.fromString("2.5.6.2");
const ORG_NAME_FORM = ObjectIdentifier.fromString("2.5.15.3");
const OBSOLETE_ORG_NAME_FORM = ObjectIdentifier.fromString("1.3.6.1.4.1.99999.1");
const COUNTRY_NAME_FORM = ObjectIdentifier.fromString("2.5.15.0");

function nameForm (id: ObjectIdentifier, namedObjectClass: ObjectIdentifier, obsolete?: boolean): NameFormInfo {
    return {
        id,
        namedObjectClass,
        mandatoryAttributes: namedObjectClass.isEqualTo(ORGANIZATION)
            ? [ organizationName["&id"] ]
            : [ ObjectIdentifier.fromString("2.5.4.6") ],
        optionalAttributes: [],
        obsolete,
    };
}

const ctx = {
    nameForms: new Map([
        [ ORG_NAME_FORM.toString(), nameForm(ORG_NAME_FORM, ORGANIZATION) ],
        [ OBSOLETE_ORG_NAME_FORM.toString(), nameForm(OBSOLETE_ORG_NAME_FORM, ORGANIZATION, true) ],
        [ COUNTRY_NAME_FORM.toString(), nameForm(COUNTRY_NAME_FORM, COUNTRY) ],
    ]),
} as unknown as Context;

function adminPoint (governingStructureRule?: number): Vertex {
    return {
        dse: {
            id: 1,
            rdn: [
                new AttributeTypeAndValue(
                    organizationName["&id"],
                    organizationName.encoderFor["&Type"]!({ uTF8String: "Foobar" }, DER),
                ),
            ],
            structuralObjectClass: ORGANIZATION,
            governingStructureRule,
        } as DSE,
        subordinates: null,
    };
}

function rule (
    id: number,
    nf: ObjectIdentifier,
    superiorStructureRules?: number[],
    obsolete?: boolean,
): DITStructureRuleDescription {
    return new DITStructureRuleDescription(id, nf, superiorStructureRules, undefined, undefined, obsolete);
}

describe("getSubschemaAdminPointGSR", () => {
    it("returns undefined when there are no structure rules", () => {
        expect(getSubschemaAdminPointGSR(ctx, adminPoint(), [])).toBeUndefined();
    });

    it("selects a top-level rule whose name form applies to the admin point", () => {
        expect(getSubschemaAdminPointGSR(ctx, adminPoint(), [ rule(1, ORG_NAME_FORM) ])).toBe(1);
    });

    it("ignores rules having superior structure rules", () => {
        expect(getSubschemaAdminPointGSR(ctx, adminPoint(), [ rule(2, ORG_NAME_FORM, [ 1 ]) ])).toBeUndefined();
    });

    it("ignores rules whose name form is for another object class", () => {
        expect(getSubschemaAdminPointGSR(ctx, adminPoint(), [ rule(1, COUNTRY_NAME_FORM) ])).toBeUndefined();
    });

    it("ignores obsolete rules and rules with obsolete or unknown name forms", () => {
        expect(getSubschemaAdminPointGSR(ctx, adminPoint(), [
            rule(1, ORG_NAME_FORM, undefined, true),
            rule(2, OBSOLETE_ORG_NAME_FORM),
            rule(3, ObjectIdentifier.fromString("1.3.6.1.4.1.99999.2")),
        ])).toBeUndefined();
    });

    it("retains the current governing structure rule if it still applies", () => {
        expect(getSubschemaAdminPointGSR(ctx, adminPoint(2), [
            rule(1, ORG_NAME_FORM),
            rule(2, ORG_NAME_FORM),
        ])).toBe(2);
    });

    it("selects another applicable rule when the current one was removed", () => {
        expect(getSubschemaAdminPointGSR(ctx, adminPoint(1), [ rule(2, ORG_NAME_FORM) ])).toBe(2);
    });

    it("returns undefined when the current rule was removed and none other applies", () => {
        expect(getSubschemaAdminPointGSR(ctx, adminPoint(1), [ rule(2, ORG_NAME_FORM, [ 1 ]) ])).toBeUndefined();
    });
});
