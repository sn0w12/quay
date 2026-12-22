import { describe, expect, it } from "vitest";

import {
    estimateStrength,
    generatePassword,
    normalizeGeneratorOptions,
} from "@/lib/generator";

describe("password generator", () => {
    it("honours length and character classes", () => {
        for (let i = 0; i < 25; i++) {
            const password = generatePassword({
                length: 24,
                lowercase: true,
                uppercase: true,
                numbers: true,
                symbols: false,
            });
            expect(password).toHaveLength(24);
            expect(password).toMatch(/[a-z]/);
            expect(password).toMatch(/[A-Z]/);
            expect(password).toMatch(/[0-9]/);
            expect(password).toMatch(/^[a-zA-Z0-9]+$/);
        }
    });

    it("avoids ambiguous characters when asked", () => {
        for (let i = 0; i < 20; i++) {
            const password = generatePassword({
                length: 64,
                avoidAmbiguous: true,
            });
            expect(password).not.toMatch(/[Il1O0o]/);
        }
    });

    it("normalizes invalid options", () => {
        const options = normalizeGeneratorOptions({
            length: 2,
            lowercase: false,
            uppercase: false,
            numbers: false,
            symbols: false,
        });
        expect(options.length).toBe(8);
        expect(options.lowercase).toBe(true);
    });

    it("scores stronger passwords higher", () => {
        expect(estimateStrength("abc").score).toBeLessThan(
            estimateStrength("SuperSecret-2026!").score
        );
        expect(estimateStrength("").bits).toBe(0);
    });
});
