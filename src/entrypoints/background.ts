import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";

import type { VaultRequest } from "@/lib/messages";

import {
    activePendingBasicAuth,
    decideBasicAuth,
    getPendingBasicAuth,
} from "@/background/basicAuthApproval";
import {
    resolveFaviconDataUrl,
    resolveFaviconUrl,
} from "@/background/favicons";
import { handleGeneratorMessage } from "@/background/generatorHistory";
import {
    activePendingPasskey,
    decidePasskey,
    getPendingPasskey,
    unlockPendingPasskey,
} from "@/background/passkeyApproval";
import {
    chooseConditionalPasskey,
    clearConditionalPasskeys,
    handleAlarm,
    handleBasicAuth,
    handlePasskeyCreate,
    handlePasskeyGet,
    handleVaultRequest,
    listConditionalPasskeys,
    restoreVaultOnStartup,
    searchPasskeyChoices,
    type PasskeyRequestContext,
} from "@/background/vault";

interface TrackedPasskeyRequest {
    controller: AbortController;
    tabId?: number;
    frameId: number;
    origin: string;
}

const passkeyRequests = new Map<string, TrackedPasskeyRequest>();
const basicAuthAttempts = new Map<string, { count: number; at: number }>();
const BASIC_AUTH_RETRY_WINDOW_MS = 60_000;
const CONTENT_VAULT_TYPES = new Set([
    "vault.matches",
    "vault.reveal",
    "vault.saveGenerated",
    "vault.updatePassword",
]);

type SenderTrust = "ui" | "content" | "invalid";

function senderTrust(sender: RuntimeSender): SenderTrust {
    if (sender.id !== browser.runtime.id) return "invalid";
    if ((sender.url ?? "").startsWith(browser.runtime.getURL("/"))) {
        return "ui";
    }
    if (sender.tab?.id !== undefined) return "content";
    return "invalid";
}

function unauthorized(sendResponse: SendResponse): false {
    sendResponse({ ok: false, error: "Unauthorized sender" });
    return false;
}

function passkeyRequestKey(
    requestId: string,
    sender: RuntimeSender
): string {
    return `${sender.tab?.id ?? "ui"}:${sender.frameId ?? 0}:${requestId}`;
}

function allowBasicAuthAttempt(requestId: string | undefined): boolean {
    if (!requestId) return true;
    const now = Date.now();
    for (const [id, attempt] of basicAuthAttempts) {
        if (now - attempt.at > BASIC_AUTH_RETRY_WINDOW_MS) {
            basicAuthAttempts.delete(id);
        }
    }
    const existing = basicAuthAttempts.get(requestId);
    if (existing) {
        existing.count += 1;
        existing.at = now;
        return existing.count <= 1;
    }
    if (basicAuthAttempts.size >= 512) basicAuthAttempts.clear();
    basicAuthAttempts.set(requestId, { count: 1, at: now });
    return true;
}

async function injectDetector(tabId: number): Promise<void> {
    await browser.scripting.executeScript({
        target: { tabId, allFrames: true },
        files: ["/content-scripts/content.js"],
    });
}

async function injectDetectorIntoOpenTabs(): Promise<void> {
    try {
        const tabs = await browser.tabs.query({
            url: ["http://*/*", "https://*/*"],
        });
        await Promise.allSettled(
            tabs.map((tab) =>
                tab.id ? injectDetector(tab.id) : Promise.resolve()
            )
        );
    } catch {
        // No accessible tabs.
    }
}

function senderOrigin(url: string | undefined): string | null {
    let origin: string | null = null;
    try {
        origin = new URL(url ?? "").origin;
    } catch {
        origin = null;
    }
    return !origin || origin === "null" ? null : origin;
}

interface RuntimeMessage {
    type?: string;
    id?: unknown;
    approved?: unknown;
    cipherId?: unknown;
    credentialId?: unknown;
    name?: unknown;
    username?: unknown;
    password?: unknown;
    query?: unknown;
    requestId?: unknown;
    options?: unknown;
    conditional?: unknown;
    siteUrl?: unknown;
    value?: unknown;
}

interface RuntimeSender {
    id?: string;
    url?: string;
    frameId?: number;
    tab?: { id?: number };
}

type SendResponse = (response: unknown) => void;

function handleBasicAuthMessage(
    message: RuntimeMessage,
    trust: SenderTrust,
    sendResponse: SendResponse
): boolean | undefined {
    if (
        message.type !== "basicAuth.pending" &&
        message.type !== "basicAuth.active" &&
        message.type !== "basicAuth.decide"
    ) {
        return undefined;
    }
    if (trust !== "ui") return unauthorized(sendResponse);
    if (message.type === "basicAuth.pending") {
        sendResponse({
            ok: true,
            data: getPendingBasicAuth(String(message.id ?? "")),
        });
        return false;
    }
    if (message.type === "basicAuth.active") {
        sendResponse({ ok: true, data: activePendingBasicAuth() });
        return false;
    }
    decideBasicAuth(String(message.id ?? ""), {
        approved: Boolean(message.approved),
        cipherId:
            typeof message.cipherId === "string"
                ? message.cipherId
                : undefined,
    });
    sendResponse({ ok: true });
    return false;
}

function handlePasskeyApprovalMessage(
    message: RuntimeMessage,
    sender: RuntimeSender,
    trust: SenderTrust,
    sendResponse: SendResponse
): boolean | undefined {
    if (message.type === "passkey.cancel") {
        if (trust !== "content" && trust !== "ui") {
            return unauthorized(sendResponse);
        }
        passkeyRequests
            .get(passkeyRequestKey(String(message.requestId ?? ""), sender))
            ?.controller.abort();
        sendResponse({ ok: true });
        return false;
    }
    if (
        message.type !== "passkey.pending" &&
        message.type !== "passkey.active" &&
        message.type !== "passkey.decide" &&
        message.type !== "passkey.unlock" &&
        message.type !== "passkey.search"
    ) {
        return undefined;
    }
    if (trust !== "ui") return unauthorized(sendResponse);
    if (message.type === "passkey.pending") {
        sendResponse({
            ok: true,
            data: getPendingPasskey(String(message.id ?? "")),
        });
        return false;
    }
    if (message.type === "passkey.active") {
        sendResponse({ ok: true, data: activePendingPasskey() });
        return false;
    }
    if (message.type === "passkey.decide") {
        decidePasskey(String(message.id ?? ""), {
            approved: Boolean(message.approved),
            cipherId:
                typeof message.cipherId === "string"
                    ? message.cipherId
                    : undefined,
            credentialId:
                typeof message.credentialId === "string"
                    ? message.credentialId
                    : undefined,
            name: typeof message.name === "string" ? message.name : undefined,
            username:
                typeof message.username === "string"
                    ? message.username
                    : undefined,
        });
        sendResponse({ ok: true });
        return false;
    }
    if (message.type === "passkey.unlock") {
        unlockPendingPasskey(
            String(message.id ?? ""),
            String(message.password ?? "")
        ).then(
            (data) => sendResponse({ ok: true, data }),
            (error: unknown) =>
                sendResponse({
                    ok: false,
                    error:
                        error instanceof Error
                            ? error.message
                            : String(error),
                    code: (error as { code?: string } | null)?.code,
                })
        );
        return true;
    }
    searchPasskeyChoices(String(message.query ?? "")).then(
        (data) => sendResponse({ ok: true, data }),
        () => sendResponse({ ok: false, data: [] })
    );
    return true;
}

function handlePasskeyConditionalMessage(
    message: RuntimeMessage,
    sender: RuntimeSender,
    trust: SenderTrust,
    sendResponse: SendResponse
): boolean | undefined {
    if (
        message.type !== "passkey.conditionalList" &&
        message.type !== "passkey.conditionalChoose"
    ) {
        return undefined;
    }
    if (trust !== "content") return unauthorized(sendResponse);
    const origin = senderOrigin(sender.url);
    if (message.type === "passkey.conditionalList") {
        if (!origin || sender.tab?.id === undefined) {
            sendResponse({ ok: true, data: [] });
            return false;
        }
        listConditionalPasskeys({
            tabId: sender.tab.id,
            frameId: sender.frameId ?? 0,
            origin,
        }).then(
            (data) => sendResponse({ ok: true, data }),
            () => sendResponse({ ok: true, data: [] })
        );
        return true;
    }
    if (!origin || sender.tab?.id === undefined) {
        sendResponse({
            ok: false,
            error: "This passkey request is not available here",
        });
        return false;
    }
    chooseConditionalPasskey(
        String(message.requestId ?? ""),
        String(message.credentialId ?? ""),
        String(message.cipherId ?? ""),
        {
            tabId: sender.tab.id,
            frameId: sender.frameId ?? 0,
            origin,
        }
    ).then(
        () => sendResponse({ ok: true }),
        (error: unknown) =>
            sendResponse({
                ok: false,
                error: error instanceof Error ? error.message : String(error),
            })
    );
    return true;
}

function handlePasskeyOperationMessage(
    message: RuntimeMessage,
    sender: RuntimeSender,
    trust: SenderTrust,
    sendResponse: SendResponse
): boolean | undefined {
    if (message.type !== "passkey.create" && message.type !== "passkey.get") {
        return undefined;
    }
    if (trust !== "content") return unauthorized(sendResponse);
    const origin = senderOrigin(sender.url);
    if (!origin) {
        sendResponse({
            ok: false,
            error: { name: "SecurityError", message: "Invalid origin" },
        });
        return false;
    }
    const requestId =
        typeof message.requestId === "string" && message.requestId
            ? message.requestId
            : crypto.randomUUID();
    const key = passkeyRequestKey(requestId, sender);
    if (!passkeyRequests.has(key)) {
        let tabPending = 0;
        for (const entry of passkeyRequests.values()) {
            if (entry.tabId === sender.tab?.id) tabPending++;
        }
        if (tabPending >= 3) {
            sendResponse({
                ok: false,
                error: {
                    name: "NotAllowedError",
                    message: "Too many passkey requests",
                },
            });
            return false;
        }
    }
    passkeyRequests.get(key)?.controller.abort();
    const controller = new AbortController();
    passkeyRequests.set(key, {
        controller,
        tabId: sender.tab?.id,
        frameId: sender.frameId ?? 0,
        origin,
    });
    const context: PasskeyRequestContext = {
        requestId,
        signal: controller.signal,
        tabId: sender.tab?.id,
        frameId: sender.frameId ?? 0,
        conditional: Boolean(message.conditional),
    };
    const task =
        message.type === "passkey.create"
            ? handlePasskeyCreate(message.options, origin, context)
            : handlePasskeyGet(message.options, origin, context);
    task.then(
        (data) => sendResponse({ ok: true, data }),
        (error: unknown) =>
            sendResponse({
                ok: false,
                error: {
                    name:
                        error instanceof Error && error.name
                            ? error.name
                            : "NotAllowedError",
                    message:
                        error instanceof Error ? error.message : String(error),
                },
            })
    ).finally(() => {
        if (passkeyRequests.get(key)?.controller === controller) {
            passkeyRequests.delete(key);
        }
    });
    return true;
}

function handleContentMessage(
    message: RuntimeMessage,
    sender: RuntimeSender,
    trust: SenderTrust,
    sendResponse: SendResponse
): boolean | undefined {
    if (message.type === "favicon.resolve") {
        if (trust !== "ui") return unauthorized(sendResponse);
        resolveFaviconUrl(String(message.siteUrl ?? ""))
            .then((url) => sendResponse({ ok: true, data: url }))
            .catch(() => sendResponse({ ok: true, data: null }));
        return true;
    }
    if (message.type === "favicon.inline") {
        if (trust !== "ui" && trust !== "content") {
            return unauthorized(sendResponse);
        }
        resolveFaviconDataUrl(String(message.siteUrl ?? ""))
            .then((url) => sendResponse({ ok: true, data: url }))
            .catch(() => sendResponse({ ok: true, data: null }));
        return true;
    }
    if (message.type === "content.ensureDetector") {
        if (trust !== "ui") return unauthorized(sendResponse);
        browser.tabs
            .query({ active: true, lastFocusedWindow: true })
            .then((tabs) => {
                const tab = tabs.find(
                    (item) =>
                        item.id !== undefined &&
                        typeof item.url === "string" &&
                        /^https?:/i.test(item.url)
                );
                if (!tab?.id) {
                    sendResponse({ ok: false });
                    return;
                }
                injectDetector(tab.id)
                    .then(() => sendResponse({ ok: true }))
                    .catch(() => sendResponse({ ok: false }));
            })
            .catch(() => sendResponse({ ok: false }));
        return true;
    }
    if (message.type === "content.ensureUi") {
        if (trust !== "content") return unauthorized(sendResponse);
        const tabId = sender.tab?.id;
        const frameId = sender.frameId ?? 0;
        if (tabId === undefined) {
            sendResponse({ ok: false, error: "No tab" });
            return false;
        }
        browser.scripting
            .executeScript({
                target: { tabId, frameIds: [frameId] },
                files: ["/ui.js"],
            })
            .then(() => sendResponse({ ok: true }))
            .catch((error: unknown) =>
                sendResponse({
                    ok: false,
                    error:
                        error instanceof Error
                            ? error.message
                            : String(error),
                })
            );
        return true;
    }
    return undefined;
}

function dispatchMessage(
    message: RuntimeMessage,
    sender: RuntimeSender,
    sendResponse: SendResponse
): boolean {
    const trust = senderTrust(sender);
    if (trust === "invalid") return false;
    const basicAuth = handleBasicAuthMessage(message, trust, sendResponse);
    if (basicAuth !== undefined) return basicAuth;
    const passkeyApproval = handlePasskeyApprovalMessage(
        message,
        sender,
        trust,
        sendResponse
    );
    if (passkeyApproval !== undefined) return passkeyApproval;
    const passkeyConditional = handlePasskeyConditionalMessage(
        message,
        sender,
        trust,
        sendResponse
    );
    if (passkeyConditional !== undefined) return passkeyConditional;
    const passkeyOperation = handlePasskeyOperationMessage(
        message,
        sender,
        trust,
        sendResponse
    );
    if (passkeyOperation !== undefined) return passkeyOperation;
    const content = handleContentMessage(message, sender, trust, sendResponse);
    if (content !== undefined) return content;
    if (
        (message.type === "generator.history.list" ||
            message.type === "generator.history.clear") &&
        trust !== "ui"
    ) {
        return unauthorized(sendResponse);
    }
    const generator = handleGeneratorMessage(message, sendResponse);
    if (generator !== undefined) return generator;
    if (!message.type || !message.type.startsWith("vault.")) {
        return false;
    }
    if (trust === "content" && !CONTENT_VAULT_TYPES.has(message.type)) {
        sendResponse({ ok: false, error: "Unauthorized sender" });
        return false;
    }
    handleVaultRequest(message as unknown as VaultRequest, sender.url).then(
        sendResponse,
        (error: unknown) => {
            sendResponse({
                ok: false,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    );
    return true;
}

export default defineBackground(() => {
    const sessionStorage = browser.storage.session;
    if (typeof sessionStorage.setAccessLevel === "function") {
        sessionStorage
            .setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })
            .catch(() => {});
    }

    browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (!message) return false;
        return dispatchMessage(
            message as RuntimeMessage,
            sender,
            sendResponse
        );
    });
    browser.webRequest.onAuthRequired.addListener(
        (details, asyncCallback): undefined => {
            if (details.isProxy || !details.url || !asyncCallback) {
                return undefined;
            }
            if (!allowBasicAuthAttempt(details.requestId)) {
                asyncCallback({});
                return undefined;
            }
            handleBasicAuth(details.url, details.scheme).then(
                (credentials) =>
                    asyncCallback(
                        credentials ? { authCredentials: credentials } : {}
                    ),
                () => asyncCallback({})
            );
            return undefined;
        },
        { urls: ["<all_urls>"] },
        ["asyncBlocking"]
    );

    browser.alarms.onAlarm.addListener((alarm) => {
        void handleAlarm(alarm);
    });

    browser.tabs.onRemoved.addListener((tabId) => {
        clearConditionalPasskeys(tabId);
    });

    browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
        if (changeInfo.status === "loading") {
            clearConditionalPasskeys(tabId);
        }
    });

    browser.commands.onCommand.addListener(async (command) => {
        if (command !== "fill-login") return;
        const [tab] = await browser.tabs.query({
            active: true,
            currentWindow: true,
        });
        if (!tab?.id) return;
        browser.tabs
            .sendMessage(tab.id, { type: "content.fillBest" })
            .catch(() => {});
    });

    browser.runtime.onStartup.addListener(() => {
        void restoreVaultOnStartup();
        void injectDetectorIntoOpenTabs();
    });
    browser.runtime.onInstalled.addListener(() => {
        void injectDetectorIntoOpenTabs();
    });
    void restoreVaultOnStartup();
});
