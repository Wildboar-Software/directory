import type { LDAPSyntaxDecoderOptions } from "@wildboar/ldap";
import type { Context } from "../types.js";
import { getLDAPSyntax } from "./getLDAPSyntax.js";

/** Provide the CLI's schema lookups to an LDAP syntax decoder. */
export default function getLDAPSyntaxDecoderOptions (ctx: Context): LDAPSyntaxDecoderOptions {
    return {
        resolveOID: (name, namespace) => {
            const key = name.toLowerCase();
            const attribute = ctx.attributes.get(key)?.id;
            if (namespace === "ATTRIBUTE") return attribute;
            if (namespace !== undefined && namespace !== "OBJECT-CLASS") return undefined;
            let id = namespace === undefined ? attribute : undefined;
            for (const oc of ctx.objectClasses.values()) {
                if (oc.name?.toLowerCase() !== key) continue;
                if (id && id.toString() !== oc.id.toString()) return undefined;
                id = oc.id;
            }
            return id;
        },
        getAttributeDecoder: ({ oid, descriptor }) => {
            const type = oid ?? (descriptor && ctx.attributes.get(descriptor.toLowerCase())?.id);
            return type ? getLDAPSyntax(ctx, type)?.decoder : undefined;
        },
    };
}
