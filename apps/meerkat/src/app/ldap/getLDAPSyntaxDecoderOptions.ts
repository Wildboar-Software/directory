import type { LDAPSyntaxDecoderOptions } from "@wildboar/ldap";
import type { Context } from "../types/index.js";
import { getLDAPSyntax } from "../x500/getLDAPSyntax.js";

/** Provide directory schema lookups for a caller of an LDAP syntax decoder. */
export default function getLDAPSyntaxDecoderOptions (ctx: Context): LDAPSyntaxDecoderOptions {
    return {
        resolveOID: (name, namespace) => {
            const key = name.toLowerCase();
            const id = ctx.nameToObjectIdentifier.get(key) ?? ctx.nameToObjectIdentifier.get(name);
            switch (namespace) {
                case "ATTRIBUTE":
                    return ctx.attributeTypes.get(key)?.id
                        ?? (id && ctx.attributeTypes.get(id.toString())?.id);
                case "OBJECT-CLASS":
                    return ctx.objectClasses.get(key)?.id
                        ?? (id && ctx.objectClasses.get(id.toString())?.id);
                case undefined:
                    return id;
                default:
                    return undefined;
            }
        },
        getAttributeDecoder: ({ oid, descriptor }) => {
            const type = oid ?? (descriptor && ctx.attributeTypes.get(descriptor.toLowerCase())?.id);
            return type ? getLDAPSyntax(ctx, type)?.decoder : undefined;
        },
    };
}
