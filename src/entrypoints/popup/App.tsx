import { TriangleAlert } from "lucide";
import { Show, createSignal, onCleanup } from "solid-js";
import { browser } from "wxt/browser";

import { sendVaultRequest, type VaultStatus } from "@/lib/messages";
import { AuthView } from "@/popup/AuthView";
import { BasicAuthPrompt } from "@/popup/BasicAuthPrompt";
import type { InitialPopupState } from "@/popup/initial";
import { PasskeyPrompt } from "@/popup/PasskeyPrompt";
import { errorMessage, type VaultData } from "@/popup/shared";
import { VaultApp } from "@/popup/VaultApp";
import { Alert, AlertDescription, AlertTitle } from "@/ui/components/alert";
import { Button } from "@/ui/components/button";
import { Icon } from "@/ui/components/icon";
import { Spinner } from "@/ui/components/spinner";

export function App(props: { initial?: InitialPopupState | null }) {
    const [status, setStatus] = createSignal<VaultStatus | null>(
        props.initial?.status ?? null
    );
    const [vault, setVault] = createSignal<VaultData | null>(
        props.initial?.vault ?? null
    );
    const [fatal, setFatal] = createSignal<string | null>(null);
    const [loading, setLoading] = createSignal(!props.initial);
    const [passkeyId, setPasskeyId] = createSignal<string | null>(null);
    const [basicAuthId, setBasicAuthId] = createSignal<string | null>(null);
    const queryPasskeyId = new URLSearchParams(location.search).get("id");
    const queryBasicAuthId = new URLSearchParams(location.search).get(
        "basicAuth"
    );
    let openedForPasskey = false;
    let openedForBasicAuth = false;
    let isActionPopup = false;

    async function detectActionPopup(): Promise<boolean> {
        if (queryPasskeyId || queryBasicAuthId) return true;
        if (!browser.tabs?.getCurrent) return true;
        try {
            return (await browser.tabs.getCurrent()) === undefined;
        } catch {
            return true;
        }
    }

    async function fetchActivePasskey(): Promise<string | null> {
        try {
            const response = (await browser.runtime.sendMessage({
                type: "passkey.active",
            })) as { ok?: boolean; data?: { id?: string } | null } | undefined;
            return response?.ok && typeof response.data?.id === "string"
                ? response.data.id
                : null;
        } catch {
            return null;
        }
    }

    async function syncPasskey() {
        const id = await fetchActivePasskey();
        if (id) {
            openedForPasskey = true;
            setPasskeyId(id);
            setLoading(false);
            return;
        }
        if (openedForPasskey) {
            openedForPasskey = false;
            setPasskeyId(null);
            window.close();
            return;
        }
        setPasskeyId(null);
    }

    async function fetchActiveBasicAuth(): Promise<string | null> {
        try {
            const response = (await browser.runtime.sendMessage({
                type: "basicAuth.active",
            })) as { ok?: boolean; data?: { id?: string } | null } | undefined;
            return response?.ok && typeof response.data?.id === "string"
                ? response.data.id
                : null;
        } catch {
            return null;
        }
    }

    async function syncBasicAuth() {
        const id = await fetchActiveBasicAuth();
        if (id) {
            openedForBasicAuth = true;
            setBasicAuthId(id);
            setLoading(false);
            return;
        }
        if (openedForBasicAuth) {
            openedForBasicAuth = false;
            setBasicAuthId(null);
            window.close();
            return;
        }
        setBasicAuthId(null);
    }

    const onRuntimeMessage = (message: { type?: string } | undefined) => {
        if (message?.type === "passkey.pendingChanged") {
            void syncPasskey();
        } else if (message?.type === "basicAuth.pendingChanged") {
            void syncBasicAuth();
        }
    };

    async function refreshStatus(): Promise<VaultStatus | null> {
        try {
            const next = await sendVaultRequest<VaultStatus>({
                type: "vault.status",
            });
            setStatus(next);
            return next;
        } catch (caught) {
            setFatal(errorMessage(caught));
            return null;
        }
    }

    async function bootstrap() {
        if (!props.initial) setLoading(true);
        setFatal(null);
        browser.runtime
            .sendMessage({ type: "content.ensureDetector" })
            .catch(() => {});
        if (queryPasskeyId) {
            openedForPasskey = true;
            setPasskeyId(queryPasskeyId);
            setLoading(false);
            return;
        }
        if (queryBasicAuthId) {
            openedForBasicAuth = true;
            setBasicAuthId(queryBasicAuthId);
            setLoading(false);
            return;
        }
        if (isActionPopup) {
            const activePasskey = await fetchActivePasskey();
            if (activePasskey) {
                openedForPasskey = true;
                setPasskeyId(activePasskey);
                setLoading(false);
                return;
            }
            const activeBasicAuth = await fetchActiveBasicAuth();
            if (activeBasicAuth) {
                openedForBasicAuth = true;
                setBasicAuthId(activeBasicAuth);
                setLoading(false);
                return;
            }
        }
        const next = await refreshStatus();
        if (next?.state === "unlocked") {
            if (vault()) return setLoading(false);
            try {
                const data = await sendVaultRequest<VaultData>({
                    type: "vault.list",
                });
                setVault(data);
            } catch (caught) {
                setVault(null);
                setFatal(errorMessage(caught));
            }
        } else {
            setVault(null);
        }
        setLoading(false);
    }

    void detectActionPopup().then((popup) => {
        isActionPopup = popup;
        if (popup) {
            browser.runtime.onMessage.addListener(onRuntimeMessage);
        }
        return bootstrap();
    });
    onCleanup(() => browser.runtime.onMessage.removeListener(onRuntimeMessage));

    function handleUnlocked(data: VaultData) {
        setStatus((previous) =>
            previous ? { ...previous, state: "unlocked" } : previous
        );
        setVault(data);
        void refreshStatus();
    }

    function handleVault(data: VaultData) {
        setVault(data);
    }

    async function lock() {
        await sendVaultRequest({ type: "vault.lock" });
        setVault(null);
        await refreshStatus();
    }

    async function logout() {
        await sendVaultRequest({ type: "vault.logout" });
        setVault(null);
        await refreshStatus();
    }

    function handleLockTimeoutChange(minutes: number) {
        setStatus((previous) =>
            previous ? { ...previous, lockTimeoutMinutes: minutes } : previous
        );
    }

    const activePrompt = () => {
        const passkey = passkeyId();
        if (passkey) return { kind: "passkey" as const, id: passkey };
        const basicAuth = basicAuthId();
        return basicAuth ? { kind: "basicAuth" as const, id: basicAuth } : null;
    };

    return (
        <Show
            when={activePrompt()}
            keyed
            fallback={
                <Show
                    when={!loading()}
                    fallback={
                        <div class="flex h-40 w-full items-center justify-center">
                            <Spinner
                                class="size-5 text-muted-foreground"
                                label="Loading"
                            />
                        </div>
                    }
                >
                    <Show
                        when={!fatal()}
                        fallback={
                            <div class="flex w-full flex-col gap-3 p-5">
                                <Alert variant="error">
                                    <Icon icon={TriangleAlert} class="size-4" />
                                    <AlertTitle>
                                        Something went wrong
                                    </AlertTitle>
                                    <AlertDescription>
                                        {fatal()}
                                    </AlertDescription>
                                </Alert>
                                <Button
                                    class="w-full"
                                    onClick={() => {
                                        setFatal(null);
                                        void bootstrap();
                                    }}
                                >
                                    Try again
                                </Button>
                            </div>
                        }
                    >
                        <Show
                            when={vault()}
                            fallback={
                                <Show when={status()}>
                                    {(current) => (
                                        <AuthView
                                            mode={
                                                current().state === "locked"
                                                    ? "locked"
                                                    : "setup"
                                            }
                                            defaultServerUrl={
                                                current().serverUrl
                                            }
                                            defaultEmail={current().email}
                                            onUnlocked={handleUnlocked}
                                            onSwitchAccount={logout}
                                        />
                                    )}
                                </Show>
                            }
                        >
                            {(data) => (
                                <VaultApp
                                    data={data()}
                                    lockTimeoutMinutes={
                                        status()?.lockTimeoutMinutes ?? 15
                                    }
                                    onVault={handleVault}
                                    onLockTimeoutChange={
                                        handleLockTimeoutChange
                                    }
                                    onLock={lock}
                                    onLogout={logout}
                                />
                            )}
                        </Show>
                    </Show>
                </Show>
            }
        >
            {(prompt) =>
                prompt.kind === "passkey" ? (
                    <PasskeyPrompt id={prompt.id} />
                ) : (
                    <BasicAuthPrompt id={prompt.id} />
                )
            }
        </Show>
    );
}
