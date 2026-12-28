import type { AttributeCombination } from "@wildboar/x500/ServiceAdministration";
import type { Filter } from "@wildboar/x500/DirectoryAbstractService";
import { checkAttributeCombination } from "./checkAttributeCombination.js";
import { commonName, streetAddress } from "@wildboar/x500/SelectedAttributeTypes";
import { AttributeValueAssertion } from "@wildboar/x500/InformationFramework";
import { BER } from "@wildboar/asn1/functional";

describe("checkAttributeCombination", () => {
    it("should not find any violations in the simplest compliant case", () => {
        const violations: AttributeCombination[] = [];
        const filter: Filter = {
            item: {
                equality: new AttributeValueAssertion(
                    commonName["&id"],
                    commonName.encoderFor["&Type"]!({ uTF8String: "John Doe" }, BER),
                ),
            },
        };
        const combo: AttributeCombination = {
            attribute: commonName["&id"],
        };
        checkAttributeCombination(filter, combo, true, violations);
        expect(violations).toHaveLength(0);
    });

    it("should not find any violations in the simplest compliant AND case", () => {
        const violations: AttributeCombination[] = [];
        const filter: Filter = {
            and: [
                {
                    item: {
                        equality: new AttributeValueAssertion(
                            commonName["&id"],
                            commonName.encoderFor["&Type"]!({ uTF8String: "John Doe" }, BER),
                        ),
                    },
                },
                {
                    item: {
                        equality: new AttributeValueAssertion(
                            streetAddress["&id"],
                            streetAddress.encoderFor["&Type"]!({ uTF8String: "123 Main St" }, BER),
                        ),
                    },
                },
            ]
        };
        const combo: AttributeCombination = {
            and: [
                { attribute: commonName["&id"] },
                { attribute: streetAddress["&id"] },
            ],
        };
        checkAttributeCombination(filter, combo, true, violations);
        expect(violations).toHaveLength(0);
    });

    it("should not find any violations in the simplest compliant OR case", () => {
        const violations: AttributeCombination[] = [];
        const filter: Filter = {
            or: [
                {
                    item: {
                        equality: new AttributeValueAssertion(
                            commonName["&id"],
                            commonName.encoderFor["&Type"]!({ uTF8String: "John Doe" }, BER),
                        ),
                    },
                },
                {
                    item: {
                        equality: new AttributeValueAssertion(
                            streetAddress["&id"],
                            streetAddress.encoderFor["&Type"]!({ uTF8String: "123 Main St" }, BER),
                        ),
                    },
                },
            ]
        };
        // The combination requires commonName or streetAddress. After converting
        // the filter to DNF, each conjunction term asserts one of those types,
        // so the combination is satisfied.
        const combo: AttributeCombination = {
            or: [
                { attribute: commonName["&id"] },
                { attribute: streetAddress["&id"] },
            ],
        };
        checkAttributeCombination(filter, combo, true, violations);
        expect(violations).toHaveLength(0);
    });

    it("should not find any violations in an empty AND case", () => {
        const violations: AttributeCombination[] = [];
        const filter: Filter = {
            and: [],
        };
        const combo: AttributeCombination = {
            and: [],
        };
    });

    it("should not find any violations in an empty OR case", () => {
        const violations: AttributeCombination[] = [];
        const filter: Filter = {
            or: [],
        };
        const combo: AttributeCombination = {
            or: [],
        };
        checkAttributeCombination(filter, combo, true, violations);
        expect(violations).toHaveLength(0);
    });
});
