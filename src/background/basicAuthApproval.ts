import { browser, type Browser } from "wxt/browser";

import { openActionPopup } from "./actionPopup";

export interface BasicAuthPromptChoice {
    id: string;
    name: string;
    username: string;
    siteUrl: string | null;
}

export interface BasicAuthRequestMatch extends BasicAuthPromptChoice {
    password: string;
}

export interface PendingBasicAuthData {
    url: string;
    host: string;
    choices: BasicAuthPromptChoice[];
}

export interface BasicAuthCredential {
    username: string;
    password: string;
}

export interface BasicAuthDecision {
    approved: boolean;
    cipherId?: string;
}

interface PendingEntry {
    data: PendingBasicAuthData;
    credentials: Map<string, BasicAuthCredential>;
    resolve: (credential: BasicAuthCredential | null) => void;
    ui: "popup" | "window";
    windowId: number | null;
    popupPort: Browser.runtime.Port | null;
    timer: ReturnType<typeof setTimeout>;
    cleanup: () => void;
}

const pending = new Map<string, PendingEntry>();
const MAX_PENDING_BASIC_AUTH = 8;

function notifyPendingChanged(): void {
    browser.runtime
        .sendMessage({ type: "basicAuth.pendingChanged" })
        .catch(() => {});
}

function finish(id: string, credential: BasicAuthCredential | null): void {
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
    entry.resolve(credential);
}

export function activePendingBasicAuth(): {
    id: string;
    data: PendingBasicAuthData;
} | null {
    let active: { id: string; data: PendingBasicAuthData } | null = null;
    for (const [id, entry] of pending) {
        if (entry.ui === "popup") active = { id, data: entry.data };
    }
    return active;
}

function openBasicAuthWindow(id: string): void {
    const entry = pending.get(id);
    if (!entry) return;
    entry.ui = "window";
    notifyPendingChanged();
    browser.windows
        .create({
            url: browser.runtime.getURL(`/popup.html?basicAuth=${id}`),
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
        .catch(() => finish(id, null));
}

function isExtensionUiPort(port: Browser.runtime.Port): boolean {
    const sender = port.sender;
    if (!sender || sender.id !== browser.runtime.id) return false;
    return (sender.url ?? "").startsWith(browser.runtime.getURL("/"));
}

browser.runtime.onConnect.addListener((port) => {
    if (port.name !== "basicAuth.ui" || !isExtensionUiPort(port)) return;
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
        finish(attachedId, null);
    });
});

browser.windows.onRemoved.addListener((windowId) => {
    for (const [id, entry] of pending) {
        if (entry.windowId === windowId) {
            pending.delete(id);
            clearTimeout(entry.timer);
            entry.cleanup();
            notifyPendingChanged();
            entry.resolve(null);
        }
    }
});

function openBasicAuthUi(id: string): void {
    void openActionPopup().then((opened) => {
        if (!opened) openBasicAuthWindow(id);
    });
}

export function requestBasicAuthApproval(input: {
    url: string;
    host: string;
    matches: BasicAuthRequestMatch[];
    signal?: AbortSignal;
}): Promise<BasicAuthCredential | null> {
    const id = crypto.randomUUID();
    const credentials = new Map<string, BasicAuthCredential>();
    for (const match of input.matches) {
        credentials.set(match.id, {
            username: match.username,
            password: match.password,
        });
    }
    const data: PendingBasicAuthData = {
        url: input.url,
        host: input.host,
        choices: input.matches.map((match) => ({
            id: match.id,
            name: match.name,
            username: match.username,
            siteUrl: match.siteUrl,
        })),
    };
    return new Promise((resolve) => {
        if (input.signal?.aborted || pending.size >= MAX_PENDING_BASIC_AUTH) {
            resolve(null);
            return;
        }
        const onAbort = () => finish(id, null);
        const timer = setTimeout(() => finish(id, null), 120_000);
        const entry: PendingEntry = {
            data,
            credentials,
            resolve,
            ui: "popup",
            windowId: null,
            popupPort: null,
            timer,
            cleanup: () => {
                input.signal?.removeEventListener("abort", onAbort);
            },
        };
        pending.set(id, entry);
        notifyPendingChanged();
        input.signal?.addEventListener("abort", onAbort, { once: true });
        openBasicAuthUi(id);
    });
}

export function getPendingBasicAuth(id: string): PendingBasicAuthData | null {
    return pending.get(id)?.data ?? null;
}

export function decideBasicAuth(id: string, decision: BasicAuthDecision): void {
    const entry = pending.get(id);
    if (!entry) return;
    const credential =
        decision.approved && decision.cipherId
            ? (entry.credentials.get(decision.cipherId) ?? null)
            : null;
    finish(id, credential);
}
