import { describe, expect, it } from "vitest";

import {
    GENERATOR_HISTORY_LIMIT,
    GENERATOR_HISTORY_TTL_MS,
    normalizeGeneratorOptions,
    pruneGeneratorHistory,
    pushGeneratorHistory,
    type GeneratorHistoryEntry,
} from "@/lib/generator";

describe("generator history", () => {
    it("adds new passwords to the front", () => {
        const first = pushGeneratorHistory([], "first", 100, "id-1");
        expect(first).toEqual([{ id: "id-1", value: "first", createdAt: 100 }]);

        const second = pushGeneratorHistory(first, "second", 200, "id-2");
        expect(second).toEqual([
            { id: "id-2", value: "second", createdAt: 200 },
            { id: "id-1", value: "first", createdAt: 100 },
        ]);
    });

    it("moves duplicate passwords to the front without duplicating", () => {
        const entries: GeneratorHistoryEntry[] = [
            { id: "a", value: "first", createdAt: 300 },
            { id: "b", value: "second", createdAt: 200 },
            { id: "c", value: "third", createdAt: 100 },
        ];
        const next = pushGeneratorHistory(entries, "third", 400, "d");
        expect(next).toEqual([
            { id: "d", value: "third", createdAt: 400 },
            { id: "a", value: "first", createdAt: 300 },
            { id: "b", value: "second", createdAt: 200 },
        ]);
    });

    it("ignores empty passwords and caps the list", () => {
        const entries: GeneratorHistoryEntry[] = [
            { id: "a", value: "first", createdAt: 100 },
        ];
        expect(pushGeneratorHistory(entries, "", 200, "b")).toBe(entries);

        let history: GeneratorHistoryEntry[] = [];
        for (let index = 0; index < GENERATOR_HISTORY_LIMIT + 5; index++) {
            history = pushGeneratorHistory(
                history,
                `password-${index}`,
                index,
                `id-${index}`
            );
        }
        expect(history).toHaveLength(GENERATOR_HISTORY_LIMIT);
        expect(history[0].value).toBe(
            `password-${GENERATOR_HISTORY_LIMIT + 4}`
        );
        expect(history.at(-1)?.value).toBe("password-5");
    });
    it("supports a custom retention window and never", () => {
        const now = 1_000_000;
        const entries: GeneratorHistoryEntry[] = [
            { id: "old", value: "old", createdAt: now - 5000 },
            { id: "new", value: "new", createdAt: now - 1000 },
        ];
        expect(pruneGeneratorHistory(entries, now, 3000)).toEqual([entries[1]]);
        expect(pruneGeneratorHistory(entries, now, 0)).toEqual(entries);
    });

    it("drops entries older than the retention window", () => {
        const now = 1_000_000_000_000;
        const entries: GeneratorHistoryEntry[] = [
            {
                id: "old",
                value: "old",
                createdAt: now - GENERATOR_HISTORY_TTL_MS - 1,
            },
            {
                id: "edge",
                value: "edge",
                createdAt: now - GENERATOR_HISTORY_TTL_MS,
            },
            { id: "fresh", value: "fresh", createdAt: now - 1000 },
        ];
        expect(pruneGeneratorHistory(entries, now)).toEqual([
            { id: "fresh", value: "fresh", createdAt: now - 1000 },
        ]);
    });
});

describe("generator options", () => {
    it("normalizes partial saved options", () => {
        expect(
            normalizeGeneratorOptions({
                length: 200,
                symbols: false,
                avoidAmbiguous: true,
            })
        ).toEqual({
            length: 128,
            lowercase: true,
            uppercase: true,
            numbers: true,
            symbols: false,
            avoidAmbiguous: true,
        });
    });

    it("falls back to lowercase when no character set is selected", () => {
        const options = normalizeGeneratorOptions({
            lowercase: false,
            uppercase: false,
            numbers: false,
            symbols: false,
            length: 1,
        });
        expect(options.length).toBe(8);
        expect(options.lowercase).toBe(true);
    });
});
