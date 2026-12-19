import { Buffer } from "node:buffer";
import {
    ASN1Element,
    ASN1TagClass,
    ASN1UniversalType,
    ObjectIdentifier,
} from "@wildboar/asn1";
import type { EXTENSION, Extension } from "@wildboar/pki-stub";
import type { GeneralName } from "@wildboar/x500/CertificateExtensions";
import type { RDNSequence } from "@wildboar/x500/InformationFramework";
import {
    aAissuingDistributionPoint,
    altSignatureAlgorithm,
    altSignatureValue,
    associatedInformation,
    authorityKeyIdentifier,
    authorizationValidation,
    baseUpdateTime,
    basicConstraints,
    certificateIssuer,
    certificatePolicies,
    cRLDistributionPoints,
    cRLNumber,
    crlScope,
    cRLStreamIdentifier,
    deltaCRLIndicator,
    deltaInfo,
    expiredCertsOnCRL,
    extKeyUsage,
    freshestCRL,
    holdInstructionCode,
    inhibitAnyPolicy,
    invalidityDate,
    issuerAltName,
    issuingDistributionPoint,
    keyUsage,
    nameConstraints,
    orderedList,
    policyConstraints,
    policyMappings,
    privateKeyUsagePeriod,
    protRestrict,
    reasonCode,
    revokedGroups,
    statusReferrals,
    subjectAltName,
    subjectAltPublicKeyInfo,
    subjectDirectoryAttributes,
    subjectKeyIdentifier,
    toBeRevoked,
} from "@wildboar/x500/CertificateExtensions";
import {
    acceptableCertPolicies,
    acceptablePrivilegePolicies,
    allowedAttributeAssignments,
    attributeDescriptor,
    attributeMappings,
    authorityAttributeIdentifier,
    basicAttConstraints,
    delegatedNameConstraints,
    groupAC,
    holderNameConstraints,
    indirectIssuer,
    issuedOnBehalfOf,
    noAssertion,
    noRevAvail,
    roleSpecCertIdentifier,
    singleUse,
    sOAIdentifier,
    targetingInformation,
    timeSpecification,
    userNotice,
} from "@wildboar/x500/AttributeCertificateDefinitions";
import {
    authorityInfoAccess,
    subjectInfoAccess,
} from "@wildboar/x500/PkiPmiExternalDataTypes";
import type { Context } from "../types/index.js";
import { stringifyGN } from "../x500/stringifyGN.js";
import stringifyDN from "../x500/stringifyDN.js";

const INDENT: string = "  ";
const MAX_DEPTH: number = 32;
const HEX_LINE_LENGTH: number = 60;

const knownExtensions: Record<string, EXTENSION<any>> = {
    aAissuingDistributionPoint,
    acceptableCertPolicies,
    acceptablePrivilegePolicies,
    allowedAttributeAssignments,
    altSignatureAlgorithm,
    altSignatureValue,
    associatedInformation,
    attributeDescriptor,
    attributeMappings,
    authorityAttributeIdentifier,
    authorityInfoAccess,
    authorityKeyIdentifier,
    authorizationValidation,
    baseUpdateTime,
    basicAttConstraints,
    basicConstraints,
    certificateIssuer,
    certificatePolicies,
    cRLDistributionPoints,
    cRLNumber,
    crlScope,
    cRLStreamIdentifier,
    delegatedNameConstraints,
    deltaCRLIndicator,
    deltaInfo,
    expiredCertsOnCRL,
    extKeyUsage,
    freshestCRL,
    groupAC,
    holdInstructionCode,
    holderNameConstraints,
    indirectIssuer,
    inhibitAnyPolicy,
    invalidityDate,
    issuedOnBehalfOf,
    issuerAltName,
    issuingDistributionPoint,
    keyUsage,
    nameConstraints,
    noAssertion,
    noRevAvail,
    orderedList,
    policyConstraints,
    policyMappings,
    privateKeyUsagePeriod,
    protRestrict,
    reasonCode,
    revokedGroups,
    roleSpecCertIdentifier,
    singleUse,
    sOAIdentifier,
    statusReferrals,
    subjectAltName,
    subjectAltPublicKeyInfo,
    subjectDirectoryAttributes,
    subjectInfoAccess,
    subjectKeyIdentifier,
    targetingInformation,
    timeSpecification,
    toBeRevoked,
    userNotice,
};

interface ExtensionSpec {
    name: string;
    decode: (el: ASN1Element) => unknown;
}

const extensionsByOID: Map<string, ExtensionSpec> = new Map(
    Object.entries(knownExtensions)
        .filter(([ , ext ]) => ext["&id"] && ext.decoderFor["&ExtnType"])
        .map(([ name, ext ]) => [
            ext["&id"]!.toString(),
            {
                name,
                decode: ext.decoderFor["&ExtnType"]!,
            },
        ]),
);

const generalNameAlternatives: Set<string> = new Set([
    "otherName",
    "rfc822Name",
    "dNSName",
    "x400Address",
    "directoryName",
    "ediPartyName",
    "uniformResourceIdentifier",
    "iPAddress",
    "registeredID",
]);

function printBits (bits: Uint8ClampedArray): string {
    return `'${Array.from(bits).join("")}'B`;
}

function printElement (el: ASN1Element): string {
    if (
        (el.tagClass === ASN1TagClass.universal)
        && (el.tagNumber !== ASN1UniversalType.sequence)
        && (el.tagNumber !== ASN1UniversalType.set)
    ) {
        try {
            return el.toString();
        } catch {
            // Fall through to hexadecimal.
        }
    }
    return `#${Buffer.from(el.toBytes()).toString("hex")}`;
}

function isGeneralName (value: object): value is GeneralName {
    const keys = Object.keys(value);
    return (keys.length === 1) && generalNameAlternatives.has(keys[0]);
}

function isName (value: object): value is { rdnSequence: RDNSequence } {
    const keys = Object.keys(value);
    return (keys.length === 1) && (keys[0] === "rdnSequence") && Array.isArray((value as any).rdnSequence);
}

/**
 * Returns a single-line rendering for values that have one, or `undefined`
 * if the value must be rendered as a nested structure.
 */
function printScalar (ctx: Context, value: unknown): string | undefined {
    if (value === null) {
        return "NULL";
    }
    switch (typeof value) {
        case "boolean": return value ? "TRUE" : "FALSE";
        case "number":
        case "bigint": return value.toString();
        case "string": return value;
        default: break;
    }
    if (value instanceof Date) {
        return value.toISOString();
    }
    if (value instanceof ObjectIdentifier) {
        return value.toString();
    }
    if (value instanceof Uint8ClampedArray) {
        return printBits(value);
    }
    if (value instanceof Uint8Array) {
        return Buffer.from(value).toString("hex");
    }
    if (value instanceof ASN1Element) {
        return printElement(value);
    }
    if (Array.isArray(value)) {
        return (value.length === 0) ? "(empty)" : undefined;
    }
    if (typeof value === "object") {
        if (isGeneralName(value)) {
            try {
                return stringifyGN(ctx, value);
            } catch {
                return undefined;
            }
        }
        if (isName(value)) {
            try {
                return stringifyDN(ctx, value.rdnSequence);
            } catch {
                return undefined;
            }
        }
        return undefined;
    }
    return String(value);
}

function printValue (ctx: Context, value: unknown, depth: number = 0): string[] {
    const scalar = printScalar(ctx, value);
    if (scalar !== undefined) {
        return [ scalar ];
    }
    if (depth >= MAX_DEPTH) {
        return [ "..." ];
    }
    const lines: string[] = [];
    if (Array.isArray(value)) {
        for (const item of value) {
            const itemLines = printValue(ctx, item, depth + 1);
            lines.push(`- ${itemLines[0]}`);
            for (let i = 1; i < itemLines.length; i++) {
                lines.push(INDENT + itemLines[i]);
            }
        }
        return lines;
    }
    for (const [ rawKey, fieldValue ] of Object.entries(value as object)) {
        if ((fieldValue === undefined) || (rawKey === "_unrecognizedExtensionsList")) {
            continue;
        }
        // Fields named after reserved words get a trailing underscore.
        const key = rawKey.endsWith("_") ? rawKey.slice(0, -1) : rawKey;
        const fieldScalar = printScalar(ctx, fieldValue);
        if (fieldScalar !== undefined) {
            lines.push(`${key}: ${fieldScalar}`);
            continue;
        }
        lines.push(`${key}:`);
        for (const line of printValue(ctx, fieldValue, depth + 1)) {
            lines.push(INDENT + line);
        }
    }
    return (lines.length > 0) ? lines : [ "(empty)" ];
}

/**
 * Decodes an X.509v3 extension, if it is recognized, and returns its value
 * as human-readable lines of text.
 *
 * @returns The lines, or `undefined` if the extension is not recognized.
 * @throws If the extension is recognized but its value is malformed.
 */
export function printExtensionValue (ctx: Context, ext: Extension): string[] | undefined {
    const spec = extensionsByOID.get(ext.extnId.toString());
    if (!spec) {
        return undefined;
    }
    return printValue(ctx, spec.decode(ext.valueElement()));
}

/**
 * Renders an X.509v3 extension as a key and a value for display in the web
 * admin console. The value is the hexadecimal encoding of the extension
 * value, followed by a human-readable rendering of it, if the extension is
 * recognized.
 */
export function renderExtension (ctx: Context, ext: Extension): { key: string, value: string } {
    const oid = ext.extnId.toString();
    const name = extensionsByOID.get(oid)?.name;
    const criticality = ext.critical ? ", critical" : "";
    const key = name
        ? `Extension: ${name} (${oid}${criticality})`
        : `Extension: ${oid}${criticality ? " (critical)" : ""}`;
    const hex = Buffer.from(ext.extnValue).toString("hex");
    const lines: string[] = [];
    for (let i = 0; i < hex.length; i += HEX_LINE_LENGTH) {
        lines.push(hex.slice(i, i + HEX_LINE_LENGTH));
    }
    let readable: string[] | undefined;
    try {
        readable = printExtensionValue(ctx, ext);
    } catch {
        readable = [ "(Malformed extension value)" ];
    }
    if (readable) {
        lines.push("", ...readable);
    }
    return {
        key,
        value: lines.join("\r\n"),
    };
}
