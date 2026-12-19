import { rdnFromJson } from "./rdnFromJson.js";

describe("rdnFromJson", () => {
    it("decodes a hex-encoded value that fills the whole input", () => {
        // PrintableString "abc"
        const rdn = rdnFromJson({ "2.5.4.3": "#1303616263" });
        expect(rdn).toHaveLength(1);
        expect(rdn[0].value.printableString).toBe("abc");
    });

    it("rejects trailing data after the encoded value", () => {
        // PrintableString "abc" followed by two stray bytes.
        expect(() => rdnFromJson({ "2.5.4.3": "#13036162630000" }))
            .toThrow("Trailing data after ASN.1 element.");
    });
});
