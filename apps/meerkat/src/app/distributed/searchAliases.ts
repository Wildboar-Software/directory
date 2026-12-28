import type { Vertex, ClientAssociation } from "../types/index.js";
import type { MeerkatContext } from "../ctx.js";
import { BOOLEAN, TRUE } from "@wildboar/asn1";
import { asDITDescending, dnStartsWith } from "@wildboar/dn";
import getNamingMatcherGetter from "../x500/getNamingMatcherGetter.js";
import {
    SearchArgument,
    SearchResultData,
} from "@wildboar/x500/DirectoryAbstractService";
import {
    SearchArgumentData,
} from "@wildboar/x500/DirectoryAbstractService";
import {
    SearchArgumentData_subset_oneLevel,
    SearchArgumentData_subset_wholeSubtree,
} from "@wildboar/x500/DirectoryAbstractService";
import { getOptionallyProtectedValue } from "@wildboar/x500";
import {
    ChainingArguments,
} from "@wildboar/x500/DistributedOperations";
import OperationDispatcher from "./OperationDispatcher.js";
import type {
    SearchState,
} from "./search_i.js";
import type { InvokeId } from "@wildboar/x500/CommonProtocolSpecification";
import { strict as assert } from "node:assert";
import { referral } from "@wildboar/x500/DirectoryAbstractService";
import { serviceError } from "@wildboar/x500/DirectoryAbstractService";
import {
    ServiceProblem_unavailable,
    ServiceProblem_busy,
} from "@wildboar/x500/DirectoryAbstractService";
import { compareCode } from "@wildboar/x500";
import {
    PartialOutcomeQualifier,
} from "@wildboar/x500/DirectoryAbstractService";
import {
    ContinuationReference,
} from "@wildboar/x500/DistributedOperations";
import {
    ReferenceType_self,
} from "@wildboar/x500/DistributedOperations";
import {
    OperationProgress,
} from "@wildboar/x500/DistributedOperations";
import {
    OperationProgress_nameResolutionPhase_notStarted,
} from "@wildboar/x500/DistributedOperations";
import {
    AccessPointInformation,
} from "@wildboar/x500/DistributedOperations";
import type {
    DistinguishedName,
} from "@wildboar/x500/InformationFramework";
import { getServiceAdminPoint } from "../dit/getServiceAdminPoint.js";
import getDistinguishedName from "../x500/getDistinguishedName.js";

/**
 * @summary The Search Aliases Procedure, as defined in ITU Recommendation X.518.
 * @description
 *
 * The Search Aliases Procedure, as defined in ITU Recommendation X.518 (2016),
 * Section 19.3.2.2.9.
 *
 * @param ctx The context object
 * @param assn The client association
 * @param target The target object
 * @param argument The search argument
 * @param chaining The chaining arguments
 * @param ret The mutable search state.
 * @returns Nothing. This function mutates the search state by reference.
 *
 * @function
 * @async
 */
export
async function searchAliases (
    ctx: MeerkatContext,
    assn: ClientAssociation,
    target: Vertex,
    argument: SearchArgument,
    chaining: ChainingArguments,
    ret: SearchState,
): Promise<void> {
    const aliasedEntryName = target.dse.alias?.aliasedEntryName;
    assert(aliasedEntryName);
    const aen = asDITDescending(aliasedEntryName);
    const data = getOptionallyProtectedValue(argument);
    const namingMatcher = getNamingMatcherGetter(ctx);
    const subset = data.subset ?? SearchArgumentData._default_value_for_subset;
    if (subset === SearchArgumentData_subset_wholeSubtree) { // Same as !== baseObject or oneLevel
        const baseObject = asDITDescending(data.baseObject.rdnSequence);
        if (dnStartsWith(baseObject, aen, namingMatcher) === true) {
            return;
        }
        if (chaining.targetObject) {
            const chainingTarget = asDITDescending(chaining.targetObject);
            if (dnStartsWith(chainingTarget, aen, namingMatcher) === true) {
                return;
            }
        }
        const prefixFoundInTrace = chaining.traceInformation
            .some((ti) => {
                if (!ti.targetObject) {
                    return false;
                }
                const traceTarget = asDITDescending(ti.targetObject.rdnSequence);
                return dnStartsWith(traceTarget, aen, namingMatcher) === true;
            });
        if (prefixFoundInTrace) {
            return;
        }
    }
    const requestor: DistinguishedName | undefined = data
        .securityParameters
        ?.certification_path
        ?.userCertificate
        .toBeSigned
        .subject
        .rdnSequence
        ?? chaining.originator
        ?? data.requestor
        ?? assn.boundNameAndUID?.dn;

    // Step 4.
    const isInServiceSpecAdministration = !!ret.governingSearchRule;
    if (isInServiceSpecAdministration) {
        const serviceSpecAdminPoint = getServiceAdminPoint(target);
        if (serviceSpecAdminPoint) {
            const ssapDN = getDistinguishedName(serviceSpecAdminPoint);
            if (dnStartsWith(aen, ssapDN, namingMatcher) !== true) {
                return;
            }
        }
    }

    const invokeId: InvokeId = {
        present: 0, // REVIEW: Will this be a problem?
    };
    const entryOnly: BOOLEAN = (subset === SearchArgumentData_subset_oneLevel);
    const newChaining: ChainingArguments = new ChainingArguments(
        requestor,
        aen,
        undefined,
        [],
        TRUE,
        undefined,
        undefined,
        undefined,
        undefined,
        chaining.timeLimit,
        undefined,
        entryOnly,
        chaining.uniqueIdentifier,
        chaining.authenticationLevel,
        undefined,
        chaining.excludeShadows,
    );
    const outcome = await OperationDispatcher.dispatchLocalSearchDSPRequest(
        ctx,
        assn,
        invokeId,
        argument,
        newChaining,
    );
    if ("result" in outcome) {
        const data = getOptionallyProtectedValue<SearchResultData>(outcome.result);
        if ("searchInfo" in data) {
            for (let i = 0, toPush = data.searchInfo.entries; i < toPush.length; i++) {
                ret.results.push(toPush[i]);
            }
        } else if ("uncorrelatedSearchInfo" in data) {
            for (let i = 0, toPush = data.uncorrelatedSearchInfo; i < toPush.length; i++) {
                ret.resultSets.push(toPush[i]);
            }
        }
    } else if (outcome.errcode) {
        if (compareCode(outcome.errcode, referral["&errorCode"]!)) {
            const errorParam = referral.decoderFor["&ParameterType"]!(outcome.error);
            const errorData = getOptionallyProtectedValue(errorParam);
            if (ret.poq && ret.poq.unexplored) {
                ret.poq.unexplored.push(errorData.candidate);
            } else if (ret.poq && !ret.poq.unexplored) {
                ret.poq = new PartialOutcomeQualifier(
                    ret.poq.limitProblem,
                    [ errorData.candidate ],
                    ret.poq.unavailableCriticalExtensions,
                    ret.poq.unknownErrors,
                    ret.poq.queryReference,
                    ret.poq.overspecFilter,
                    ret.poq.notification,
                    ret.poq.entryCount,
                );
            } else if (!ret.poq) {
                ret.poq = new PartialOutcomeQualifier(
                    undefined,
                    [ errorData.candidate ],
                );
            }
        } else if (compareCode(outcome.errcode, serviceError["&errorCode"]!)) {
            const errorParam = serviceError.decoderFor["&ParameterType"]!(outcome.error);
            const errorData = getOptionallyProtectedValue(errorParam);
            if (
                (errorData.problem === ServiceProblem_unavailable)
                || (errorData.problem === ServiceProblem_busy)
            ) {
                const cr = new ContinuationReference(
                    {
                        rdnSequence: aen,
                    },
                    undefined,
                    new OperationProgress(
                        OperationProgress_nameResolutionPhase_notStarted,
                        undefined,
                    ),
                    undefined,
                    ReferenceType_self,
                    [
                        new AccessPointInformation(
                            ctx.dsa.accessPoint.ae_title,
                            ctx.dsa.accessPoint.address,
                            ctx.dsa.accessPoint.protocolInformation,
                            undefined,
                            undefined,
                            undefined,
                        ),
                    ],
                    entryOnly,
                    undefined,
                    TRUE, // returnToDUA
                    undefined,
                );
                if (ret.poq && ret.poq.unexplored) {
                    ret.poq.unexplored.push(cr);
                } else if (ret.poq && !ret.poq.unexplored) {
                    ret.poq = new PartialOutcomeQualifier(
                        ret.poq.limitProblem,
                        [ cr ],
                        ret.poq.unavailableCriticalExtensions,
                        ret.poq.unknownErrors,
                        ret.poq.queryReference,
                        ret.poq.overspecFilter,
                        ret.poq.notification,
                        ret.poq.entryCount,
                    );
                } else if (!ret.poq) {
                    ret.poq = new PartialOutcomeQualifier(
                        undefined,
                        [ cr ],
                    );
                }
            }
        }
    }
}

export default searchAliases;
