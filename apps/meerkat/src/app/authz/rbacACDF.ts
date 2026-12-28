import { Buffer } from "node:buffer";
import { Context, Vertex, ClientAssociation, RBAC_ACDF } from "../types/index.js";
import { compareRDNSequence as compareDistinguishedName } from "@wildboar/dn";
import {
    SignedSecurityLabel,
} from "@wildboar/x500/EnhancedSecurity";
import {
    _encode_SignedSecurityLabelContent,
} from "@wildboar/x500/EnhancedSecurity";
import {
    Context as X500Context,
} from "@wildboar/x500/InformationFramework";
import { ASN1Element, DERElement, ObjectIdentifier, TRUE_BIT, packBits } from "@wildboar/asn1";
import getNamingMatcherGetter from "../x500/getNamingMatcherGetter.js";
import { KeyObject } from "node:crypto";
import { digestOIDToNodeHash } from "../pki/digestOIDToNodeHash.js";
import * as crypto from "node:crypto";
import { AttributeType } from "@wildboar/x500/InformationFramework";
import {
    AttributeTypeAndValue,
    _encode_AttributeTypeAndValue,
} from "@wildboar/pki-stub";
import { DER } from "@wildboar/asn1/functional";
import { verifySignature } from "../pki/verifyCertPath.js";
import {
    ClassList_confidential,
    ClassList_restricted,
    ClassList_secret,
    ClassList_topSecret,
    ClassList_unmarked,
} from "@wildboar/x500/EnhancedSecurity";
import {
    SecurityClassification,
    SecurityClassification_confidential,
    SecurityClassification_restricted,
    SecurityClassification_secret,
    SecurityClassification_top_secret,
    SecurityClassification_unclassified,
    SecurityClassification_unmarked,
} from "@wildboar/x500/EnhancedSecurity";
import { ds } from "@wildboar/parity-schema/src/lib/modules/Wildboar/ds.va.js";
import { attributeValueSecurityLabelContext } from "@wildboar/x500/EnhancedSecurity";
import {
    PERMISSION_CATEGORY_ADD,
    PERMISSION_CATEGORY_MODIFY,
    PERMISSION_CATEGORY_REMOVE,
} from "@wildboar/x500";
import stringifyDN from "../x500/stringifyDN.js";
import getDistinguishedName from "../x500/getDistinguishedName.js";

export const id_simpleSecurityPolicy = ObjectIdentifier.fromParts([ 403, 1 ], ds);

const modification_permissions: number[] = [
    PERMISSION_CATEGORY_ADD,
    PERMISSION_CATEGORY_MODIFY,
    PERMISSION_CATEGORY_REMOVE,
];

/**
 * @summary A simple Rule-Based Access Control ACDF
 * @description
 *
 * This RBAC ACDF is built-in to Meerkat DSA to provide a sensible default and
 * sample ACDF.
 *
 * @param ctx The context object
 * @param assn The client association
 * @param target The target object
 * @param signedLabel The security label, after being verified
 * @param _value The value to which authorization is sought
 * @param _contexts The contexts associated with the value
 * @param _permissions The permissions sought on the attribute value
 * @returns A `boolean` indicating whether access is granted to the value
 */
export
const simple_rbac_acdf: RBAC_ACDF = (
    ctx: Context,
    assn: ClientAssociation, // This has a clearance field.
    target: Vertex,
    signedLabel: SignedSecurityLabel,
    _value: ASN1Element,
    contexts: X500Context[],
    permissions: number[],
): boolean => {
    const label = signedLabel.toBeSigned.securityLabel;
    let classification = Number(label.security_classification ?? SecurityClassification_unmarked);
    if (classification === SecurityClassification_unclassified) {
        return true; // If unclassified, the user may always see it.
    }
    /* "unmarked" is treated as more sensitive than "unclassified," but it is
    numerically lower than "unclassified" among the named integers of the
    `SecurityClassification` type. We perform the swap here. */
    if (classification === SecurityClassification_unclassified) {
        classification = 0;
    } else if (classification === SecurityClassification_unmarked) {
        classification = 1;
    }
    const policyId = label.security_policy_identifier ?? id_simpleSecurityPolicy;
    let highestClearanceLevel: number = 0;
    for (const clearance of assn.clearances) {
        if (!clearance.policyId.isEqualTo(policyId)) {
            continue;
        }
        const clearanceLevel: SecurityClassification = (() => {
            if (!clearance.classList) {
                return 0;
            }
            else if (clearance.classList[ClassList_topSecret] === TRUE_BIT) {
                return SecurityClassification_top_secret;
            }
            else if (clearance.classList[ClassList_secret] === TRUE_BIT) {
                return SecurityClassification_secret;
            }
            else if (clearance.classList[ClassList_confidential] === TRUE_BIT) {
                return SecurityClassification_confidential;
            }
            else if (clearance.classList[ClassList_restricted] === TRUE_BIT) {
                return SecurityClassification_restricted;
            }
            else if (clearance.classList[ClassList_unmarked] === TRUE_BIT) {
                /* Under the Simple Security Policy, unmarked is treated as
                being a level higher than unclassified. */
                return 1;
            }
            return 0;
        })();
        // Just to make sure that classification cannot be given a large,
        // illegitimate value to make a protected value universally inaccessible.
        // This also short circuits this function.
        if (clearanceLevel == SecurityClassification_top_secret) {
            return true;
        }
        if (clearanceLevel > highestClearanceLevel) {
            highestClearanceLevel = Number(clearanceLevel);
        }
    }

    if (highestClearanceLevel < classification) {
        return false;
    }
    /* If the user does not have top-secret clearance, but does have generally
    sufficient clearance, the only remaining reason we have to block them is if
    they are modifying the security labels themselves, in which case, access is
    denied, because, under the Simple Security Policy, you need top-secret
    clearance to modify the security labels. */
    const is_modification: boolean = permissions.some((p) => modification_permissions.includes(p));
    return (
        !is_modification
        || !contexts.some((c) => c.contextType.isEqualTo(attributeValueSecurityLabelContext["&id"]))
    );
};

/**
 * @summary Rule-Based Access Control Decision Function
 * @description
 *
 * This function evaluates access to an attribute value according to
 * Rule-Based Access Control (RBAC).
 *
 * @param ctx The context object
 * @param assn The association
 * @param target The target object
 * @param label The security label
 * @param attributeType the attribute type to which authorization is requested
 * @param value The attribute value to which authorization is requested
 * @param contexts The contexts associated with the attribute value
 * @param permissions The permissions requested on the attribute value
 * @returns A `boolean` indicating whether access is granted to the value
 *
 * @function
 */
export function rbacACDF (
    ctx: Context,
    assn: ClientAssociation, // This has a clearance field.
    target: Vertex,
    label: SignedSecurityLabel,
    attributeType: AttributeType,
    value: ASN1Element,
    contexts: X500Context[],
    permissions: number[],
): boolean {
    if (!assn.clearances.length) {
        // If the user has no clearance, only allow access for things unclassified.
        return (label.toBeSigned.securityLabel.security_classification == SecurityClassification_unclassified);
    }
    const policyId = label.toBeSigned.securityLabel.security_policy_identifier
        ?? id_simpleSecurityPolicy;
    const policyStr = policyId.toString();
    const acdf = ctx.rbacPolicies.get(policyStr);
    const relevantClearances = assn.clearances.filter((c) => c.policyId.isEqualTo(policyId));
    const userHasTopSecretClearance: boolean = relevantClearances
        .some((c) => (c.classList?.[ClassList_topSecret] === TRUE_BIT));

    const dnstr = stringifyDN(ctx, getDistinguishedName(target));
    const typestr = attributeType.toString();
    const logInfo = {
        association_id: assn.id,
        dse_id: target.dse.id,
        dse_uuid: target.dse.uuid,
        entry_uuid: target.dse.entryUUID,
        dse_dn: dnstr,
        attr_type: typestr,
    };
    if (!acdf) {
        ctx.log.trace(ctx.i18n.t("log:secpol_not_recognized", {
            oid: policyStr,
            type: typestr,
            dn: dnstr,
            uuid: target.dse.uuid,
        }), logInfo);
        /* If the policy is not understood, allow the request if unclassified or
        if the user has top-secret clearance for that policy. Otherwise, deny
        access. */
        return (
            (label.toBeSigned.securityLabel.security_classification === SecurityClassification_unclassified)
            || userHasTopSecretClearance
        );
    }

    const algstr = label.toBeSigned.attHash.algorithmIdentifier.algorithm.toString();
    const atav_hash_alg = digestOIDToNodeHash.get(algstr);
    if (!atav_hash_alg) {
        ctx.log.trace(ctx.i18n.t("log:sec_label_hash_not_recognized", {
            algid: algstr,
            type: typestr,
            dn: dnstr,
            uuid: target.dse.uuid,
        }), logInfo);
        return userHasTopSecretClearance; // Hash algorithm not understood.
    }
    const atav = new AttributeTypeAndValue(attributeType, value);
    const atav_bytes = _encode_AttributeTypeAndValue(atav).toBytes();
    const hasher = crypto.createHash(atav_hash_alg);
    hasher.update(atav_bytes);
    const calculated_digest = hasher.digest();
    const provided_digest_bytes = packBits(label.toBeSigned.attHash.hashValue);
    const provided_digest = provided_digest_bytes;

    if (Buffer.compare(calculated_digest, provided_digest)) {
        ctx.log.trace(ctx.i18n.t("log:sec_label_hash_invalid", {
            type: typestr,
            dn: dnstr,
            uuid: target.dse.uuid,
        }), logInfo);
        return userHasTopSecretClearance; // The hashes don't match up.
    }

    const namingMatcher = getNamingMatcherGetter(ctx);
    let publicKey: KeyObject | undefined;
    if ( // If no keyIdentifier, and no issuer or the issuer is this DSA...
        !label.toBeSigned.keyIdentifier
        && (
            !label.toBeSigned.issuer
            || compareDistinguishedName(
                ctx.dsa.accessPoint.ae_title.rdnSequence,
                label.toBeSigned.issuer.rdnSequence,
                namingMatcher,
            )
        )
    ) { // Then we validate the signature against this DSA's signing key.
        publicKey = ctx.config.signing.key;
    } else if (label.toBeSigned.keyIdentifier) {
        const buf = Buffer.from(label.toBeSigned.keyIdentifier);
        const key_id = buf.toString("base64");
        const authority = ctx.labellingAuthorities.get(key_id);
        if (authority === null) {
            ctx.log.trace(ctx.i18n.t("log:no_such_labelling_authority", {
                context: label.toBeSigned.issuer?.rdnSequence
                    ? "with_ladn"
                    : undefined,
                type: typestr,
                dn: dnstr,
                uuid: target.dse.uuid,
                hex: buf.toString("hex"),
                ladn: label.toBeSigned.issuer?.rdnSequence
                    ? stringifyDN(ctx, label.toBeSigned.issuer?.rdnSequence)
                    : undefined,
            }), logInfo);
            return userHasTopSecretClearance;
        }
        const issuer = label.toBeSigned.issuer;
        const authority_is_valid: boolean = !!(
            authority
            && authority.authorized
            && (
                !issuer
                || authority.issuerNames.some((iss_name) => compareDistinguishedName(
                    iss_name.rdnSequence,
                    issuer.rdnSequence,
                    namingMatcher,
                ))
            )
        );
        if (!authority_is_valid) {
            ctx.log.trace(ctx.i18n.t("log:sec_label_invalid_authority", {
                context: label.toBeSigned.issuer?.rdnSequence
                    ? "with_ladn"
                    : undefined,
                type: typestr,
                dn: dnstr,
                uuid: target.dse.uuid,
                hex: buf.toString("hex"),
                ladn: label.toBeSigned.issuer?.rdnSequence
                    ? stringifyDN(ctx, label.toBeSigned.issuer?.rdnSequence)
                    : undefined,
            }), logInfo);
            return userHasTopSecretClearance;
        }
        publicKey = authority?.publicKey;
    } else if (label.toBeSigned.issuer) {
        const issuer = label.toBeSigned.issuer;
        for (const authority of ctx.labellingAuthorities.values()) {
            if (!authority) {
                continue;
            }
            if (!authority.authorized) {
                continue;
            }
            const issuer_names_match: boolean = authority.issuerNames
                .some((iss_name) => compareDistinguishedName(
                    iss_name.rdnSequence,
                    issuer.rdnSequence,
                    namingMatcher,
                ));
            if (!issuer_names_match) {
                continue;
            }
            publicKey = authority.publicKey;
        }
    }
    if (!publicKey) {
        ctx.log.trace(ctx.i18n.t("log:sec_label_no_key", {
            type: typestr,
            dn: dnstr,
            uuid: target.dse.uuid,
        }), logInfo);
        return userHasTopSecretClearance;
    }
    const tbs_bytes = label.originalDER
        ? (() => {
            const el = new DERElement();
            if (el.fromBytes(label.originalDER, true) !== (label.originalDER).length) {
                throw new Error(ctx.i18n.t("err:trailing_data_after_asn1_element"));
            }
            const tbs = new DERElement();
            const tbsLength = tbs.fromBytes(el.value, true);
            return el.value.subarray(0, tbsLength);
        })()
        : _encode_SignedSecurityLabelContent(label.toBeSigned, DER).toBytes();
    const sig_value = packBits(label.signature);
    const sig_valid = verifySignature(
        tbs_bytes,
        label.algorithmIdentifier,
        sig_value,
        publicKey,
    );
    if (!sig_valid) {
        ctx.log.trace(ctx.i18n.t("log:sec_label_invalid_sig", {
            type: typestr,
            dn: dnstr,
            uuid: target.dse.uuid,
        }), logInfo);
        return userHasTopSecretClearance;
    }
    // At this point, we know that the label is correctly bound to the value,
    // so we can use the policy-specific RBAC ACDF.
    return acdf(ctx, assn, target, label, value, contexts, permissions);
}
