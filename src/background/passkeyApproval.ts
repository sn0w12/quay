import { browser, type Browser } from "wxt/browser";

import { openActionPopup } from "./actionPopup";

export interface PasskeyChoice {
    id: string;
    name: string;
    username: string;
    uri: string | null;
}

export interface PasskeyMatchChoice {
    cipherId: string;
    name: string;
    userName: string;
    credentialId: string;
    rpName: string;
    uri: string | null;
}

export type PendingPasskeyData =
    | {
          mode: "create";
          locked: boolean;
          email: string | null;
          rpId: string;
          rpName: string;
          userName: string;
          userDisplayName: string;
          host: string;
          choices: PasskeyChoice[];
      }
    | {
          mode: "get";
          locked: boolean;
          email: string | null;
          rpId: string;
          host: string;
          matches: PasskeyMatchChoice[];
      };

export interface PasskeyDecision {
    approved: boolean;
    cipherId?: string;
    credentialId?: string;
    name?: string;
    username?: string;
    error?: { name: string; message: string };
}

export interface PasskeyApprovalOptions {
    requestId?: string;
    signal?: AbortSignal;
    onUnlock?: (password: string) => Promise<PendingPasskeyData>;
}

interface PendingEntry {
    data: PendingPasskeyData;
    resolve: (decision: PasskeyDecision) => void;
    ui: "popup" | "window";
    windowId: number | null;
    popupPort: Browser.runtime.Port | null;
    timer: ReturnType<typeof setTimeout>;
    onUnlock?: (password: string) => Promise<PendingPasskeyData>;
    cleanup: () => void;
}

const pending = new Map<string, PendingEntry>();
const MAX_PENDING_PASSKEYS = 32;

function notifyPendingChanged(): void {
    browser.runtime
        .sendMessage({ type: "passkey.pendingChanged" })
        .catch(() => {});
}

function finish(id: string, decision: PasskeyDecision): void {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    clearTimeout(entry.timer);
    entry.cleanup();
    notifyPendingChanged();
    if (entry.windowId !== null) {
        browser.windows.remove(entry.windowId).catch(() => {});
    }
    if (entry.popupPort) {
        try {
            entry.popupPort.disconnect();
        } catch {
            entry.popupPort = null;
        }
    }
    entry.resolve(decision);
}

export function activePendingPasskey(): {
    id: string;
    data: PendingPasskeyData;
} | null {
    let active: { id: string; data: PendingPasskeyData } | null = null;
    for (const [id, entry] of pending) {
        if (entry.ui === "popup") active = { id, data: entry.data };
    }
    return active;
}

function openPasskeyWindow(id: string): void {
    const entry = pending.get(id);
    if (!entry) return;
    entry.ui = "window";
    notifyPendingChanged();
    browser.windows
        .create({
            url: browser.runtime.getURL(`/popup.html?id=${id}`),
            type: "popup",
            focused: true,
        })
        .then((created) => {
            if (created && typeof created.id === "number") {
                if (!pending.has(id)) {
                    browser.windows.remove(created.id).catch(() => {});
                    return;
                }
                entry.windowId = created.id;
            }
        })
        .catch(() => finish(id, { approved: false }));
}

function isExtensionUiPort(port: Browser.runtime.Port): boolean {
    const sender = port.sender;
    if (!sender || sender.id !== browser.runtime.id) return false;
    return (sender.url ?? "").startsWith(browser.runtime.getURL("/"));
}

browser.runtime.onConnect.addListener((port) => {
    if (port.name !== "passkey.ui" || !isExtensionUiPort(port)) return;
    let attachedId: string | null = null;
    port.onMessage.addListener((message: { id?: unknown } | undefined) => {
        const id = typeof message?.id === "string" ? message.id : "";
        if (!id) return;
        const entry = pending.get(id);
        if (!entry) {
            port.disconnect();
            return;
        }
        attachedId = id;
        entry.popupPort = port;
    });
    port.onDisconnect.addListener(() => {
        if (!attachedId) return;
        const entry = pending.get(attachedId);
        if (!entry) return;
        if (entry.popupPort === port) entry.popupPort = null;
        finish(attachedId, { approved: false });
    });
});

browser.windows.onRemoved.addListener((windowId) => {
    for (const [id, entry] of pending) {
        if (entry.windowId === windowId) {
            pending.delete(id);
            clearTimeout(entry.timer);
            entry.cleanup();
            notifyPendingChanged();
            entry.resolve({ approved: false });
        }
    }
});

function openPasskeyUi(id: string): void {
    void openActionPopup().then((opened) => {
        if (!opened) openPasskeyWindow(id);
    });
}

export function requestPasskeyApproval(
    data: PendingPasskeyData,
    options: PasskeyApprovalOptions = {}
): Promise<PasskeyDecision> {
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
        if (
            options.signal?.aborted ||
            pending.size >= MAX_PENDING_PASSKEYS
        ) {
            resolve({ approved: false });
            return;
        }
        const onAbort = () => finish(id, { approved: false });
        const timer = setTimeout(
            () => finish(id, { approved: false }),
            120_000
        );
        const entry: PendingEntry = {
            data,
            resolve,
            ui: "popup",
            windowId: null,
            popupPort: null,
            timer,
            onUnlock: options.onUnlock,
            cleanup: () => {
                options.signal?.removeEventListener("abort", onAbort);
            },
        };
        pending.set(id, entry);
        notifyPendingChanged();
        options.signal?.addEventListener("abort", onAbort, { once: true });
        openPasskeyUi(id);
    });
}

export function getPendingPasskey(id: string): PendingPasskeyData | null {
    return pending.get(id)?.data ?? null;
}

export async function unlockPendingPasskey(
    id: string,
    password: string
): Promise<PendingPasskeyData> {
    const entry = pending.get(id);
    if (!entry?.onUnlock) {
        const error = new Error("This passkey request has expired");
        error.name = "NotAllowedError";
        throw error;
    }
    let next: PendingPasskeyData;
    try {
        next = await entry.onUnlock(password);
    } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        if (code !== "bad-password" && code !== "invalid-password") {
            const name =
                error instanceof Error && error.name
                    ? error.name
                    : "NotAllowedError";
            const message =
                error instanceof Error ? error.message : String(error);
            finish(id, {
                approved: false,
                error: { name, message },
            });
        }
        throw error;
    }
    if (!pending.has(id)) {
        const error = new Error("This passkey request has expired");
        error.name = "AbortError";
        throw error;
    }
    entry.data = next;
    return next;
}

export function decidePasskey(id: string, decision: PasskeyDecision): void {
    finish(id, decision);
}
