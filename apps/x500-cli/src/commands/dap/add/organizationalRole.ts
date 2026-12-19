import { Buffer } from "node:buffer";
import type { Connection, Context } from "../../../types.js";
import destringifyDN from "../../../utils/destringifyDN.js";
import {
    Attribute,
} from "@wildboar/x500/InformationFramework";
import { attributes as selat } from "@wildboar/x500";
import { objectClasses as seloc } from "@wildboar/x500";
import {
    DER,
    _encodeObjectIdentifier,
    _encodeUTF8String,
    _encodePrintableString,
    _encodeOctetString,
} from "@wildboar/asn1/functional";
import {
    _encode_RDNSequence,
} from "@wildboar/x500/InformationFramework";
import {
    PostalAddress,
    _encode_PostalAddress,
} from "@wildboar/x500/SelectedAttributeTypes";
import {
    FacsimileTelephoneNumber,
    _encode_FacsimileTelephoneNumber,
} from "@wildboar/x500/SelectedAttributeTypes";
import do_addEntry from "../add.js";
import type { ArgumentsCamelCase } from "yargs";
import type { CommonAddOptions } from "../../../yargs/add_common_add_opts.js";

// organizationalRole OBJECT-CLASS ::= {
//     SUBCLASS OF   {top}
//     MUST CONTAIN  {commonName}
//     MAY CONTAIN   {description |
//                    LocaleAttributeSet |
//                    organizationalUnitName |
//                    PostalAttributeSet |
//                    preferredDeliveryMethod |
//                    roleOccupant |
//                    seeAlso |
//                    TelecommunicationAttributeSet}
//     LDAP-NAME      {"organizationalRole"}  -- RFC 4519
//     ID            id-oc-organizationalRole }

export
async function do_addEntry_organizationalRole (
    ctx: Context,
    conn: Connection,
    argv: ArgumentsCamelCase<CommonAddOptions> & Record<string, any>,
): Promise<void> {
    const attributes: Attribute[] = [
        new Attribute(
            selat.objectClass["&id"]!,
            [
                _encodeObjectIdentifier(seloc.organizationalRole["&id"]!, DER),
            ],
            undefined,
        ),
        ...[ argv.commonName ]
            .flat()
            .map((value: string) => new Attribute(
                selat.commonName["&id"]!,
                [
                    _encodeUTF8String(value, DER),
                ],
                undefined,
            )),
    ];
    if (argv.description?.length) {
        const values = [ argv.description ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.description["&id"]!,
            [
                _encodeUTF8String(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.seeAlso?.length) {
        const values = [ argv.seeAlso ].flat();
        for (let i = 0, toPush = values.map((value: string) => {
            const seeAlso = destringifyDN(ctx, value);
            return new Attribute(
                selat.seeAlso["&id"]!,
                [
                    _encode_RDNSequence(seeAlso, DER),
                ],
                undefined,
            );
        }); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.organizationalUnitName?.length) {
        const values = [ argv.organizationalUnitName ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.organizationalUnitName["&id"]!,
            [
                _encodeUTF8String(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.businessCategory?.length) {
        const values = [ argv.businessCategory ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.businessCategory["&id"]!,
            [
                _encodeUTF8String(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.stateOrProvinceName?.length) {
        const values = [ argv.stateOrProvinceName ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.stateOrProvinceName["&id"]!,
            [
                _encodeUTF8String(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.localityName?.length) {
        const values = [ argv.localityName ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.localityName["&id"]!,
            [
                _encodeUTF8String(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.streetAddress?.length) {
        const values = [ argv.streetAddress ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.streetAddress["&id"]!,
            [
                _encodeUTF8String(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.physicalDeliveryOfficeName?.length) {
        const values = [ argv.physicalDeliveryOfficeName ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.physicalDeliveryOfficeName["&id"]!,
            [
                _encodeUTF8String(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.postalAddress?.length) {
        const values = [ argv.postalAddress ].flat();
        for (let i = 0, toPush = values.map((value: string) => {
            const postalAddress: PostalAddress = value
                .split("$")
                .map((line) => ({
                    uTF8String: line,
                }));
            return new Attribute(
                selat.postalAddress["&id"]!,
                [
                    _encode_PostalAddress(postalAddress, DER),
                ],
                undefined,
            );
        }); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.postalCode?.length) {
        const values = [ argv.postalCode ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.postalCode["&id"]!,
            [
                _encodeUTF8String(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.postOfficeBox?.length) {
        const values = [ argv.postOfficeBox ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.postOfficeBox["&id"]!,
            [
                _encodeUTF8String(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.telephoneNumber?.length) {
        const values = [ argv.telephoneNumber ].flat();
        for (let i = 0, toPush = values.map((value: string) => new Attribute(
            selat.telephoneNumber["&id"]!,
            [
                _encodePrintableString(value, DER),
            ],
            undefined,
        )); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (argv.facsimileTelephoneNumber?.length) {
        const values = [ argv.facsimileTelephoneNumber ].flat();
        for (let i = 0, toPush = values.map((value: string) => {
            const fax: FacsimileTelephoneNumber = new FacsimileTelephoneNumber(
                value,
                undefined,
            );
            return new Attribute(
                selat.facsimileTelephoneNumber["&id"]!,
                [
                    _encode_FacsimileTelephoneNumber(fax, DER),
                ],
                undefined,
            );
        }); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    if (typeof argv.userPassword === "string") {
        attributes.push(new Attribute(
            selat.userPassword["&id"]!,
            [
                _encodeOctetString(Buffer.from(argv.userPassword, "utf-8"), DER),
            ],
            undefined,
        ));
    }
    if (argv.roleOccupant?.length) {
        const values = [ argv.roleOccupant ].flat();
        for (let i = 0, toPush = values.map((value: string) => {
            const roleOccupant = destringifyDN(ctx, value);
            return new Attribute(
                selat.roleOccupant["&id"]!,
                [
                    _encode_RDNSequence(roleOccupant, DER),
                ],
                undefined,
            );
        }); i < toPush.length; i++) {
            attributes.push(toPush[i]);
        }
    }
    return do_addEntry(ctx, conn, argv, attributes);
}

export default do_addEntry_organizationalRole;
