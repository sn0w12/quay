import { describe, expect, it } from "vitest";

import {
    cardExpiration,
    cardLast4,
    cardSummary,
    formatCardNumber,
    maskCardCode,
    maskCardNumber,
} from "@/lib/cards";
import type { CardData } from "@/lib/types";

const card: CardData = {
    cardholderName: "Ada Lovelace",
    brand: "Visa",
    number: "4242 4242 4242 4242",
    expMonth: "04",
    expYear: "2028",
    code: "123",
};

describe("card helpers", () => {
    it("formats card numbers into digit groups", () => {
        expect(formatCardNumber("4242424242424242")).toBe(
            "4242 4242 4242 4242"
        );
        expect(formatCardNumber("4242-4242 4242")).toBe("4242 4242 4242");
        expect(formatCardNumber("abc")).toBe("");
        expect(formatCardNumber("1".repeat(25))).toBe(
            "1111 1111 1111 1111 111"
        );
    });

    it("extracts the last four digits", () => {
        expect(cardLast4("4242 4242 4242 4242")).toBe("4242");
        expect(cardLast4("")).toBe("");
    });

    it("masks card numbers and security codes", () => {
        expect(maskCardNumber("4242 4242 4242 4242")).toBe("•••• 4242");
        expect(maskCardNumber("123")).toBe("•••");
        expect(maskCardNumber("")).toBe("");
        expect(maskCardCode("123")).toBe("•••");
        expect(maskCardCode("")).toBe("");
    });

    it("formats expiration and summaries", () => {
        expect(cardExpiration(card)).toBe("04/2028");
        expect(cardExpiration({ ...card, expMonth: "4" })).toBe("04/2028");
        expect(cardExpiration({ ...card, expMonth: "", expYear: "" })).toBe("");
        expect(cardSummary(card)).toBe("Visa •••• 4242");
        expect(cardSummary({ ...card, brand: "", number: "1234" })).toBe(
            "•••• 1234"
        );
        expect(
            cardSummary({
                ...card,
                brand: "",
                number: "",
                cardholderName: "Ada Lovelace",
            })
        ).toBe("Ada Lovelace");
    });
});
