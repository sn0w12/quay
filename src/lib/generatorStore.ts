import { browser } from "wxt/browser";

import {
    DEFAULT_GENERATOR_OPTIONS,
    GENERATOR_HISTORY_TTL_MS,
    normalizeGeneratorOptions,
    type GeneratorHistoryEntry,
    type GeneratorOptions,
} from "./generator";

const OPTIONS_KEY = "vw.generatorOptions";
const HISTORY_RETENTION_KEY = "vw.generatorHistoryRetentionMs";

export async function loadGeneratorHistoryRetention(): Promise<number> {
    try {
        const stored = await browser.storage.local.get(HISTORY_RETENTION_KEY);
        const raw = stored[HISTORY_RETENTION_KEY];
        if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) {
            return raw;
        }
    } catch {}
    return GENERATOR_HISTORY_TTL_MS;
}

export async function saveGeneratorHistoryRetention(
    retentionMs: number
): Promise<void> {
    const value =
        Number.isFinite(retentionMs) && retentionMs >= 0
            ? retentionMs
            : GENERATOR_HISTORY_TTL_MS;
    await browser.storage.local.set({ [HISTORY_RETENTION_KEY]: value });
}

export async function loadGeneratorOptions(): Promise<GeneratorOptions> {
    try {
        const stored = await browser.storage.local.get(OPTIONS_KEY);
        const raw = stored[OPTIONS_KEY];
        return normalizeGeneratorOptions(
            raw && typeof raw === "object"
                ? (raw as Partial<GeneratorOptions>)
                : DEFAULT_GENERATOR_OPTIONS
        );
    } catch {
        return normalizeGeneratorOptions(DEFAULT_GENERATOR_OPTIONS);
    }
}

export async function saveGeneratorOptions(
    options: GeneratorOptions
): Promise<void> {
    try {
        await browser.storage.local.set({
            [OPTIONS_KEY]: normalizeGeneratorOptions(options),
        });
    } catch {}
}

interface GeneratorHistoryResponse {
    ok?: boolean;
    data?: GeneratorHistoryEntry[];
}

export async function loadGeneratorHistory(): Promise<GeneratorHistoryEntry[]> {
    try {
        const response = (await browser.runtime.sendMessage({
            type: "generator.history.list",
        })) as GeneratorHistoryResponse | undefined;
        return response?.ok && Array.isArray(response.data)
            ? response.data
            : [];
    } catch {
        return [];
    }
}

export async function recordGeneratorPassword(
    value: string
): Promise<GeneratorHistoryEntry[]> {
    if (!value) return [];
    try {
        const response = (await browser.runtime.sendMessage({
            type: "generator.history.add",
            value,
        })) as GeneratorHistoryResponse | undefined;
        return response?.ok && Array.isArray(response.data)
            ? response.data
            : [];
    } catch {
        return [];
    }
}

export async function clearGeneratorHistory(): Promise<void> {
    try {
        await browser.runtime.sendMessage({ type: "generator.history.clear" });
    } catch {}
}
