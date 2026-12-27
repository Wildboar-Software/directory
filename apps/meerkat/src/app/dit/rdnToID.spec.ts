import { DER, _encodeUTF8String } from "@wildboar/asn1/functional";
import { AttributeTypeAndValue } from "@wildboar/x500/InformationFramework";
import { caseIgnoreMatch, commonName } from "@wildboar/x500/SelectedAttributeTypes";
import { caseIgnoreMatch as upstreamMatch } from "@wildboar/x500/matching/equality";
import { caseIgnoreMatch as storedNormalizer } from "../matching/normalizers.js";
import type { Context } from "../types/index.js";
import rdnToID from "./rdnToID.js";

const type = commonName["&id"];
const rule = caseIgnoreMatch["&id"];
const rdn = (name: string) => [new AttributeTypeAndValue(type, _encodeUTF8String(name, DER))];

function storedEntry(id: number, name: string) {
    const [{ value }] = rdn(name);
    return {
        id,
        RDN: [{
            type_oid: type.toBytes(),
            tag_class: value.tagClass,
            constructed: false,
            tag_number: value.tagNumber,
            content_octets: value.value,
        }],
    };
}

function context() {
    const findFirst = vi.fn();
    const findMany = vi.fn();
    const ctx = {
        db: { entry: { findFirst, findMany } },
        config: { entriesPerSubordinatesPage: 1 },
        attributeTypes: new Map([[type.toString(), { equalityMatchingRule: rule }]]),
        equalityMatchingRules: new Map([[rule.toString(), {
            id: rule,
            matcher: upstreamMatch,
            normalizer: storedNormalizer,
        }]]),
        matchingRulesSuitableForNaming: new Set([rule.toString()]),
    } as unknown as Context;
    return { ctx, findFirst, findMany };
}

describe("rdnToID with persisted normalization keys", () => {
    it("keeps the indexed fast path for a matching candidate", async () => {
        const { ctx, findFirst, findMany } = context();
        findFirst.mockResolvedValue(storedEntry(2, "Name"));
        expect(await rdnToID(ctx, 1, rdn("name"))).toBe(2);
        expect(findMany).not.toHaveBeenCalled();
    });

    it("does not accept an unrelated name with the same stored key", async () => {
        const { ctx, findFirst, findMany } = context();
        const dotless = storedEntry(2, "ı");
        findFirst.mockResolvedValue(dotless);
        findMany.mockResolvedValueOnce([dotless]).mockResolvedValueOnce([]);
        expect(storedNormalizer(ctx, rdn("i")[0].value)).toBe(storedNormalizer(ctx, rdn("ı")[0].value));
        expect(await rdnToID(ctx, 1, rdn("i"))).toBeUndefined();
    });

    it("finds an equivalent name whose persisted key is different", async () => {
        const { ctx, findFirst, findMany } = context();
        findFirst.mockResolvedValue(null);
        findMany.mockResolvedValueOnce([storedEntry(3, "other")])
            .mockResolvedValueOnce([storedEntry(2, "ʰ")]);
        expect(storedNormalizer(ctx, rdn("h")[0].value)).not.toBe(storedNormalizer(ctx, rdn("ʰ")[0].value));
        expect(await rdnToID(ctx, 1, rdn("h"))).toBe(2);
        expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: { id: 3 }, skip: 1 }));
    });
});
