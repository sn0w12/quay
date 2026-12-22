import { browser } from "wxt/browser";

import {
    pruneGeneratorHistory,
    pushGeneratorHistory,
    type GeneratorHistoryEntry,
} from "@/lib/generator";
import { loadGeneratorHistoryRetention } from "@/lib/generatorStore";
import {
    decryptJson,
    encryptJson,
    isEncryptedEnvelope,
} from "@/lib/secureStore";

const HISTORY_KEY = "vw.generatorHistory";

let queue: Promise<unknown> = Promise.resolve();

function isHistoryEntry(value: unknown): value is GeneratorHistoryEntry {
    if (typeof value !== "object" || value === null) return false;
    const entry = value as Record<string, unknown>;
    return (
        typeof entry.id === "string" &&
        typeof entry.value === "string" &&
        typeof entry.createdAt === "number"
    );
}

async function readHistory(): Promise<{
    entries: GeneratorHistoryEntry[];
    pruned: boolean;
}> {
    const local = await browser.storage.local.get(HISTORY_KEY);
    const storedLocal = local[HISTORY_KEY];
    let raw: unknown = null;
    let legacy = false;
    if (Array.isArray(storedLocal)) {
        raw = storedLocal;
        legacy = true;
    } else if (isEncryptedEnvelope(storedLocal)) {
        raw = await decryptJson<unknown>(storedLocal);
    }
    if (!Array.isArray(raw)) {
        const sessionStored = await browser.storage.session.get(HISTORY_KEY);
        raw = sessionStored[HISTORY_KEY];
    }
    if (!Array.isArray(raw)) return { entries: [], pruned: false };
    const valid = raw.filter(isHistoryEntry);
    const retentionMs = await loadGeneratorHistoryRetention();
    const entries = pruneGeneratorHistory(valid, Date.now(), retentionMs);
    return {
        entries,
        pruned: legacy || entries.length !== raw.length,
    };
}

async function writeHistory(entries: GeneratorHistoryEntry[]): Promise<void> {
    const encrypted = await encryptJson(entries);
    if (encrypted) {
        await browser.storage.local.set({ [HISTORY_KEY]: encrypted });
        await browser.storage.session.remove(HISTORY_KEY).catch(() => {});
        return;
    }
    await browser.storage.local.remove(HISTORY_KEY).catch(() => {});
    await browser.storage.session.set({ [HISTORY_KEY]: entries });
}

export async function listGeneratorHistory(): Promise<GeneratorHistoryEntry[]> {
    await queue;
    const { entries, pruned } = await readHistory();
    if (pruned) await writeHistory(entries);
    return entries;
}

export function addGeneratorHistory(
    value: string
): Promise<GeneratorHistoryEntry[]> {
    const task = queue.then(async () => {
        const { entries } = await readHistory();
        const next = pushGeneratorHistory(entries, value);
        await writeHistory(next);
        return next;
    });
    queue = task.catch(() => {});
    return task;
}

export async function clearGeneratorHistory(): Promise<void> {
    const task = queue.then(async () => {
        await browser.storage.local.remove(HISTORY_KEY).catch(() => {});
        await browser.storage.session.remove(HISTORY_KEY).catch(() => {});
    });
    queue = task.catch(() => {});
    await task;
}

export function handleGeneratorMessage(
    message: { type?: string; value?: unknown },
    sendResponse: (response: unknown) => void
): boolean | undefined {
    if (message.type === "generator.history.list") {
        listGeneratorHistory().then(
            (data) => sendResponse({ ok: true, data }),
            (error: unknown) =>
                sendResponse({
                    ok: false,
                    error:
                        error instanceof Error ? error.message : String(error),
                })
        );
        return true;
    }
    if (message.type === "generator.history.add") {
        const value = typeof message.value === "string" ? message.value : "";
        addGeneratorHistory(value).then(
            (data) => sendResponse({ ok: true, data }),
            (error: unknown) =>
                sendResponse({
                    ok: false,
                    error:
                        error instanceof Error ? error.message : String(error),
                })
        );
        return true;
    }
    if (message.type === "generator.history.clear") {
        clearGeneratorHistory().then(
            () => sendResponse({ ok: true, data: [] }),
            (error: unknown) =>
                sendResponse({
                    ok: false,
                    error:
                        error instanceof Error ? error.message : String(error),
                })
        );
        return true;
    }
    return undefined;
}
