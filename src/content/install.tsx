import { render } from "@solidjs/web";
import { createSignal } from "solid-js";
import { browser } from "wxt/browser";

import {
    detectField,
    fillCard,
    fillGeneratedPassword,
    fillIdentity,
    fillLogin,
    isPasswordUpdateContext,
    supportsConditionalWebAuthn,
    type DetectedField,
} from "@/lib/fields";
import { generatePassword } from "@/lib/generator";
import {
    loadGeneratorOptions,
    recordGeneratorPassword,
} from "@/lib/generatorStore";
import { sendVaultRequest } from "@/lib/messages";
import type {
    CardMatch,
    IdentityMatch,
    LoginMatch,
    RevealedSecret,
} from "@/lib/types";

import { setFillBestHandler } from "./fillBridge";
import type {
    MenuState,
    PasskeyMenuMatch,
    SaveState,
    UiController,
} from "./state";
import { ContentUi } from "./ui";

import cssText from "@/styles/app.css?inline";

const INSTALLED_MARKER = "__vwUiInstalled";

let shadowRoot: ShadowRoot | null = null;
let suppressFocus = 0;
let focusRequestId = 0;

function deepActiveElement(): Element | null {
    let active: Element | null = document.activeElement;
    while (active?.shadowRoot?.activeElement) {
        active = active.shadowRoot.activeElement;
    }
    return active;
}

function isOurNode(node: EventTarget | null): boolean {
    if (!shadowRoot || !(node instanceof Node)) return false;
    return node === shadowRoot.host || shadowRoot.contains(node);
}

export function installUi(): void {
    if (Object.prototype.hasOwnProperty.call(globalThis, INSTALLED_MARKER)) {
        return;
    }
    Object.defineProperty(globalThis, INSTALLED_MARKER, {
        value: true,
        configurable: false,
    });

    const [menu, setMenu] = createSignal<MenuState | null>(null);
    const [save, setSave] = createSignal<SaveState | null>(null);
    let keyAnchor: HTMLInputElement | null = null;

    function onAnchorKeyDown(event: KeyboardEvent) {
        if (!event.isTrusted) return;
        if (!menu() || !shadowRoot) return;
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            closeMenu();
            return;
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            const items = shadowRoot.querySelectorAll<HTMLElement>(
                '[data-slot="listbox-item"]'
            );
            if (items.length === 0) return;
            event.preventDefault();
            event.stopPropagation();
            const target =
                event.key === "ArrowDown" ? items[0] : items[items.length - 1];
            target.focus();
        }
    }

    function setMenuState(next: MenuState | null) {
        if (keyAnchor) {
            keyAnchor.removeEventListener("keydown", onAnchorKeyDown, true);
            keyAnchor = null;
        }
        setMenu(next);
        if (next) {
            keyAnchor = next.anchor;
            keyAnchor.addEventListener("keydown", onAnchorKeyDown, true);
        }
    }

    function closeMenu() {
        focusRequestId++;
        if (menu()) setMenuState(null);
    }

    function updateSave(patch: Partial<SaveState>) {
        setSave((current) => (current ? { ...current, ...patch } : current));
    }

    async function applyChoice(state: MenuState, value: string) {
        let generated: {
            password: string;
            username: string;
            usernameField: HTMLInputElement | null;
        } | null = null;
        suppressFocus++;
        try {
            if (value.startsWith("passkey:")) {
                const [, requestId, credentialId, cipherId] = value.split(":");
                if (requestId && credentialId && cipherId) {
                    await browser.runtime
                        .sendMessage({
                            type: "passkey.conditionalChoose",
                            requestId,
                            credentialId,
                            cipherId,
                        })
                        .catch(() => undefined);
                }
                return;
            }
            if (state.kind === "new-password") {
                const password = generatePassword(await loadGeneratorOptions());
                const result = fillGeneratedPassword(state.anchor, password);
                void recordGeneratorPassword(password);
                generated = {
                    password,
                    username: result.username,
                    usernameField: result.usernameField,
                };
            } else if (state.kind === "login") {
                const match = (state.matches as LoginMatch[]).find(
                    (entry) => entry.id === value
                );
                if (match) {
                    const secret = await sendVaultRequest<RevealedSecret>({
                        type: "vault.reveal",
                        kind: "login",
                        id: match.id,
                    });
                    if (secret.kind === "login") {
                        fillLogin(state.anchor, secret.username, secret.password);
                    }
                }
            } else if (state.kind === "card") {
                const match = (state.matches as CardMatch[]).find(
                    (entry) => entry.id === value
                );
                if (match) {
                    const secret = await sendVaultRequest<RevealedSecret>({
                        type: "vault.reveal",
                        kind: "card",
                        id: match.id,
                    });
                    if (secret.kind === "card") {
                        fillCard(state.anchor, secret.card);
                        state.anchor.focus({ preventScroll: true });
                    }
                }
            } else {
                const match = (state.matches as IdentityMatch[]).find(
                    (entry) => entry.id === value
                );
                if (match) {
                    const secret = await sendVaultRequest<RevealedSecret>({
                        type: "vault.reveal",
                        kind: "identity",
                        id: match.id,
                    });
                    if (secret.kind === "identity") {
                        fillIdentity(secret.identity, state.anchor);
                        state.anchor.focus({ preventScroll: true });
                    }
                }
            }
        } finally {
            suppressFocus = Math.max(0, suppressFocus - 1);
        }

        if (!generated) return;
        const host = location.hostname.replace(/^www\./, "");
        const uri =
            location.origin === "null"
                ? ""
                : `${location.origin}${location.pathname}`;
        const base: SaveState = {
            mode: "new",
            name: host || "New login",
            username: generated.username,
            password: generated.password,
            uri,
            usernameField: generated.usernameField,
            saving: false,
            saved: false,
            error: null,
        };
        if (isPasswordUpdateContext(state.anchor)) {
            try {
                const matches = await sendVaultRequest<LoginMatch[]>({
                    type: "vault.matches",
                    kind: "login",
                });
                const existing = matches?.[0];
                if (existing) {
                    setSave({
                        ...base,
                        mode: "update",
                        itemId: existing.id,
                        name: existing.name,
                        username: existing.username || generated.username,
                    });
                    return;
                }
            } catch {
                // Fall back to saving a new login.
            }
        }
        setSave(base);
    }

    function choose(value: string) {
        const state = menu();
        if (!state) return;
        setMenuState(null);
        void applyChoice(state, value);
    }

    async function resolveMatches(detected: DetectedField): Promise<{
        kind: "login" | "identity" | "card";
        matches: LoginMatch[] | IdentityMatch[] | CardMatch[];
    } | null> {
        let kind: "login" | "identity" | "card" =
            detected.kind === "identity"
                ? "identity"
                : detected.kind === "card"
                  ? "card"
                  : "login";
        let matches = await sendVaultRequest<
            LoginMatch[] | IdentityMatch[] | CardMatch[]
        >({
            type: "vault.matches",
            kind,
        });
        if (
            (!matches || matches.length === 0) &&
            kind === "login" &&
            detected.kind === "username"
        ) {
            const identities = await sendVaultRequest<IdentityMatch[]>({
                type: "vault.matches",
                kind: "identity",
            });
            if (identities && identities.length > 0) {
                kind = "identity";
                matches = identities;
            }
        }
        if (!matches || matches.length === 0) return null;
        return { kind, matches };
    }

    async function conditionalPasskeys(
        anchor: HTMLInputElement
    ): Promise<PasskeyMenuMatch[]> {
        if (!supportsConditionalWebAuthn(anchor)) return [];
        try {
            const response = (await browser.runtime.sendMessage({
                type: "passkey.conditionalList",
            })) as { ok?: boolean; data?: PasskeyMenuMatch[] } | undefined;
            return response?.ok && Array.isArray(response.data)
                ? response.data
                : [];
        } catch {
            return [];
        }
    }

    async function handleFocus(
        anchor: HTMLInputElement,
        detected: DetectedField
    ) {
        const requestId = ++focusRequestId;
        if (detected.kind === "password" && detected.newPassword) {
            setMenuState({ anchor, kind: "new-password", matches: [] });
            return;
        }
        const [resolved, passkeys] = await Promise.all([
            resolveMatches(detected).catch(() => null),
            detected.kind === "username"
                ? conditionalPasskeys(anchor)
                : Promise.resolve<PasskeyMenuMatch[]>([]),
        ]);
        if (requestId !== focusRequestId) return;
        if (deepActiveElement() !== anchor) return;
        if (passkeys.length > 0) {
            setMenuState({ anchor, kind: "login", matches: [], passkeys });
            return;
        }
        if (!resolved) {
            if (menu()?.anchor === anchor) closeMenu();
            return;
        }
        setMenuState({
            anchor,
            kind: resolved.kind,
            matches: resolved.matches,
        });
    }

    function handleFocusCandidate(target: EventTarget | null) {
        if (suppressFocus > 0) return;
        if (isOurNode(target)) return;
        if (!(target instanceof HTMLInputElement)) {
            if (menu()) closeMenu();
            return;
        }
        const detected = detectField(target);
        if (!detected) {
            if (menu()) closeMenu();
            return;
        }
        void handleFocus(target, detected);
    }

    function readUsername(pending: SaveState): string {
        const field = pending.usernameField;
        if (field && field.isConnected) {
            return field.value.trim() || pending.username;
        }
        return pending.username;
    }

    async function saveNow() {
        const pending = save();
        if (!pending || pending.saving || pending.saved) return;
        const username =
            pending.mode === "update"
                ? pending.username
                : readUsername(pending);
        updateSave({ username, saving: true, error: null });
        try {
            if (pending.mode === "update" && pending.itemId) {
                await sendVaultRequest({
                    type: "vault.updatePassword",
                    id: pending.itemId,
                    password: pending.password,
                });
            } else {
                await sendVaultRequest({
                    type: "vault.saveGenerated",
                    name: pending.name,
                    username,
                    password: pending.password,
                    uri: pending.uri,
                });
            }
            updateSave({ saving: false, saved: true, error: null });
            setTimeout(() => {
                if (save()?.saved) setSave(null);
            }, 2000);
        } catch (caught) {
            updateSave({
                saving: false,
                error:
                    caught instanceof Error ? caught.message : String(caught),
            });
        }
    }

    function dismissSave() {
        if (save()?.saving) return;
        setSave(null);
    }

    const controller: UiController = {
        menu,
        save,
        closeMenu,
        choose,
        saveNow,
        dismissSave,
    };

    function mount() {
        const contentCss = String(cssText).replace(
            /@font-face\s*\{[^}]*\}/g,
            ""
        );
        const extraCss = `
@layer properties {
    *, ::before, ::after, ::backdrop {
        --tw-border-style: solid;
        --tw-outline-style: solid;
        --tw-shadow: 0 0 #0000;
        --tw-shadow-color: initial;
        --tw-shadow-alpha: 100%;
        --tw-inset-shadow: 0 0 #0000;
        --tw-inset-shadow-color: initial;
        --tw-inset-shadow-alpha: 100%;
        --tw-ring-color: initial;
        --tw-ring-shadow: 0 0 #0000;
        --tw-inset-ring-color: initial;
        --tw-inset-ring-shadow: 0 0 #0000;
        --tw-ring-inset: initial;
        --tw-ring-offset-width: 0;
        --tw-ring-offset-color: #fff;
        --tw-ring-offset-shadow: 0 0 #0000;
        --tw-translate-x: 0;
        --tw-translate-y: 0;
        --tw-translate-z: 0;
        --tw-scale-x: 1;
        --tw-scale-y: 1;
        --tw-scale-z: 1;
        --tw-rotate-x: initial;
        --tw-rotate-y: initial;
        --tw-rotate-z: initial;
        --tw-skew-x: initial;
        --tw-skew-y: initial;
        --tw-space-x-reverse: 0;
        --tw-space-y-reverse: 0;
        --tw-divide-y-reverse: 0;
        --tw-leading: initial;
        --tw-font-weight: initial;
        --tw-tracking: initial;
        --tw-duration: initial;
        --tw-ease: initial;
        --tw-content: "";
    }
}
:host { all: initial; -webkit-user-select: none !important; user-select: none !important; }
[data-vw-root], [data-vw-root] * { -webkit-user-select: none !important; user-select: none !important; }
[data-vw-root] { font-family: var(--font-sans); color: var(--foreground); font-size: var(--text-sm); line-height: var(--text-sm--line-height); }
`;

        const style = document.createElement("style");
        style.textContent = `${contentCss}\n${extraCss}`;

        const host = document.createElement("div");
        host.setAttribute("data-vw-host", "");
        host.style.cssText =
            "all: initial !important; position: fixed !important; top: 0 !important; left: 0 !important; width: 0 !important; height: 0 !important; pointer-events: none !important; z-index: 2147483647 !important; display: block !important;";
        shadowRoot = host.attachShadow({ mode: "closed" });
        shadowRoot.appendChild(style);

        const container = document.createElement("div");
        container.setAttribute("data-vw-root", "");
        const scheme = window.matchMedia("(prefers-color-scheme: dark)");
        const applyScheme = () =>
            container.classList.toggle("dark", scheme.matches);
        applyScheme();
        scheme.addEventListener("change", applyScheme);
        shadowRoot.appendChild(container);

        (document.documentElement ?? document.body).appendChild(host);
        render(() => <ContentUi controller={controller} />, container);
    }

    function isLoginTarget(detected: DetectedField): boolean {
        return (
            detected.kind === "username" ||
            (detected.kind === "password" && !detected.newPassword)
        );
    }

    async function findFillTarget(): Promise<{
        anchor: HTMLInputElement;
        detected: DetectedField;
    } | null> {
        const active = deepActiveElement();
        if (active instanceof HTMLInputElement) {
            const detected = detectField(active);
            if (detected && isLoginTarget(detected)) {
                return { anchor: active, detected };
            }
        }
        const passwords = Array.from(
            document.querySelectorAll<HTMLInputElement>(
                'input[type="password"]'
            )
        );
        for (const password of passwords) {
            const detected = detectField(password);
            if (detected && isLoginTarget(detected)) {
                return { anchor: password, detected };
            }
        }
        const inputs = Array.from(
            document.querySelectorAll<HTMLInputElement>("input")
        );
        for (const input of inputs) {
            const detected = detectField(input);
            if (detected && isLoginTarget(detected)) {
                return { anchor: input, detected };
            }
        }
        return null;
    }

    async function fillBest() {
        const target = await findFillTarget();
        if (!target) return;
        const { anchor } = target;
        try {
            const matches = await sendVaultRequest<LoginMatch[]>({
                type: "vault.matches",
                kind: "login",
            });
            if (!matches || matches.length === 0) return;
            closeMenu();
            void applyChoice(
                { anchor, kind: "login", matches },
                matches[0].id
            );
        } catch {
            // Locked vault or unreachable background: nothing to fill.
        }
    }

    mount();

    document.addEventListener(
        "focusin",
        (event) => {
            if (!event.isTrusted) return;
            handleFocusCandidate(event.composedPath()[0] ?? null);
        },
        true
    );
    document.addEventListener(
        "click",
        (event) => {
            if (!event.isTrusted) return;
            const target = event.composedPath()[0] ?? null;
            if (
                target instanceof HTMLInputElement &&
                deepActiveElement() === target &&
                !menu()
            ) {
                handleFocusCandidate(target);
            }
        },
        true
    );
    document.addEventListener(
        "submit",
        (event) => {
            if (!event.isTrusted) return;
            const pending = save();
            if (pending && !pending.saved && !pending.saving) {
                void saveNow();
            }
        },
        true
    );
    setFillBestHandler(() => {
        void fillBest();
    });

    setTimeout(() => {
        const active = deepActiveElement();
        if (active instanceof HTMLInputElement) {
            handleFocusCandidate(active);
        }
    }, 0);
}
