import type { Context } from "../types/index.js";
import { BERElement, ObjectIdentifier } from "@wildboar/asn1";
import contextTypeFromInformationObject from "./contextTypeFromInformationObject.js";
import { EqualityMatcher, contexts as x500c } from "@wildboar/x500";
import type {
    CONTEXT,
} from "@wildboar/x500/InformationFramework";
import { type ContextMatcher } from "@wildboar/x500";
import { evaluateLanguageContext } from "@wildboar/x500/matching/context";
import { evaluateLDAPAttributeOptionContext } from "@wildboar/x500/matching/context";
import { evaluateLocaleContext } from "@wildboar/x500/matching/context";
import { evaluateTemporalContext } from "@wildboar/x500/matching/context";
import {
    distinguishedNameMatch as distinguishedNameMatcher,
    caseIgnoreMatch as caseIgnoreMatcher,
} from "@wildboar/x500/matching/equality";
import { compareElements } from "@wildboar/x500";
import {
    dl_administrator_annotation,
} from "@wildboar/x400/MHSDirectoryObjectsAndAttributes";
import {
    dl_nested_dl,
} from "@wildboar/x400/MHSDirectoryObjectsAndAttributes";
import {
    dl_reset_originator,
} from "@wildboar/x400/MHSDirectoryObjectsAndAttributes";
import { evaluateDLAdministratorAnnotationContext } from "../matching/context/dl-administrator-annotation.js";

import {
    basicServiceContext,
} from "@wildboar/parity-schema/src/lib/modules/IN-CS3-SCF-SDF-datatypes/basicServiceContext.oa.js"
import {
    lineIdentityContext,
} from "@wildboar/parity-schema/src/lib/modules/IN-CS3-SCF-SDF-datatypes/lineIdentityContext.oa.js"
import {
    assignmentContext,
} from "@wildboar/parity-schema/src/lib/modules/IN-CS3-SCF-SDF-datatypes/assignmentContext.oa.js"
import {
    basicServiceContext as basicServiceContextMatcher,
} from "../matching/context/basicServiceContext.js";
import {
    lineIdentityContext as lineIdentityContextMatcher,
} from "../matching/context/lineIdentityContext.js";
import {
    getAssignmentContext as getAssignmentContextMatcher,
} from "../matching/context/assignmentContext.js";
import { timeSpecificationMatch } from "../matching/timespec.js";

const basicServiceContextSyntax = `BasicService ::= INTEGER {
    telephony(1), faxGroup2-3(2), faxGroup4(3), teletexBasicAndMixed(4),
    teletexBazicAndProcessable(5), teletexBasic(6), syntaxBasedVideotex(7),
    internationalVideotex(8), telex(9), messageHandlingSystems(10),
    osiApplication(11), audioVisual(12)}`;

const lineIdentityContextSyntax = `Digits{B2:b2} ::= OCTET STRING(SIZE (b2.&minDigitsLength..b2.&maxDigitsLength))

IsdnAddress{SCF-SSF-BOUNDS:b2} ::= Digits{b2}`;

/**
 * @summary Initialize Meerkat DSA's internal index of known context types.
 * @description
 *
 * Initialize Meerkat DSA's internal index of known context types.
 *
 * @param ctx The context object
 * @param useDB Whether to load context types from the database.
 *  If false, only the in-memory context types will be used.
 *
 * @function
 */
export
async function loadContextTypes (ctx: Context, useDB: boolean = true): Promise<void> {
    const contextTypes: [ CONTEXT, ContextMatcher, string, string?, EqualityMatcher? ][] = [
        [ x500c.languageContext, evaluateLanguageContext, "LanguageContextSyntax" ],
        [ x500c.ldapAttributeOptionContext, evaluateLDAPAttributeOptionContext, "AttributeOptionList" ],
        [ x500c.localeContext, evaluateLocaleContext, "LocaleContextSyntax" ],
        [ x500c.temporalContext, evaluateTemporalContext, "TimeSpecification", "TimeAssertion", timeSpecificationMatch ],
        [
            dl_administrator_annotation,
            evaluateDLAdministratorAnnotationContext,
            "CHOICE {bmpstring BMPString, universalstring UniversalString}",
        ],
        [ dl_nested_dl, () => true, "NULL" ],
        [ dl_reset_originator, () => true, "NULL" ],
        [ basicServiceContext, basicServiceContextMatcher, basicServiceContextSyntax ],
        [ lineIdentityContext, lineIdentityContextMatcher, lineIdentityContextSyntax ],
        [ assignmentContext, getAssignmentContextMatcher(ctx), "DistinguishedName", undefined, distinguishedNameMatcher ],
    ];
    contextTypes
        .forEach(([ ct, matcher, valueSyntax, assertionSyntax, assertionMatcher ]) => {
            ctx.contextTypes.set(
                ct["&id"].toString(),
                contextTypeFromInformationObject(
                    ct,
                    matcher,
                    valueSyntax,
                    assertionSyntax,
                    assertionMatcher,
                ),
            );
        });

    if (!useDB) {
        return;
    }

    const cts = await ctx.db.contextDescription.findMany({
        where: {
            entry_id: null,
        },
    });
    for (const ct of cts) {
        ctx.contextTypes.set(ct.identifier, {
            id: ObjectIdentifier.fromString(ct.identifier),
            name: ct.name?.split("|"),
            description: ct.description ?? undefined,
            obsolete: ct.obsolete,
            /**
             * For some reason, you cannot specify ABSENT-MATCH in
             * `ContextDescription`.
             */
            absentMatch: ct.absentMatch,
            /**
             * ...you also cannot specify a DEFAULT-VALUE.
             */
            defaultValue: ct.defaultValue
                ? () => {
                    const el = new BERElement();
                    if (el.fromBytes(ct.defaultValue!, true) !== (ct.defaultValue!).length) {
                        throw new Error(ctx.i18n.t("err:trailing_data_after_asn1_element"));
                    }
                    return el;
                }
                : undefined,
            validator: undefined,
            syntax: ct.syntax,
            assertionSyntax: ct.assertionSyntax ?? undefined,
            matcher: compareElements,
        });
    }
}

export default loadContextTypes;
