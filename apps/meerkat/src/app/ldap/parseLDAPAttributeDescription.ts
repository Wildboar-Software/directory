import { Buffer } from "node:buffer";
import { normalizeAttributeDescription, type AttributeDescription, type DescInfo } from "@wildboar/ldap";

/** Separate the schema lookup key from the case-insensitive wire options. */
export default function parseLDAPAttributeDescription (
    description: AttributeDescription,
): Required<Pick<DescInfo, "descriptor" | "options">> {
    const descriptor = normalizeAttributeDescription(description);
    const options = Buffer.from(description)
        .toString("utf-8")
        .split(";")
        .slice(1)
        .map((option) => option.trim().replace(/[^A-Za-z0-9-]/g, "").toLowerCase() as Lowercase<string>)
        .filter(Boolean);
    return { descriptor, options };
}
