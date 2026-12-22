import { ChevronRight, Plus } from "lucide";
import { For, Show, createSignal, onCleanup } from "solid-js";
import { browser } from "wxt/browser";

import type { PendingPasskeyData } from "@/background/passkeyApproval";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/components/button";
import { Icon } from "@/ui/components/icon";
import { ScrollArea } from "@/ui/components/scroll-area";
import { Spinner } from "@/ui/components/spinner";
import { Favicon } from "@/ui/favicon";
import { PasswordField } from "@/ui/password-field";

import { PROMPT_PAGE_WRAPPER } from "./shared";

interface MessageResponse<T> {
    ok?: boolean;
    data?: T;
    error?: string;
    code?: string;
}

interface DestinationRowProps {
    active?: boolean;
    name: string;
    subtitle?: string;
    uri?: string | null;
    radio?: boolean;
    onSelect: () => void;
}

function rowClass(active: boolean): string {
    return cn(
        "flex h-auto w-full shrink-0 items-center justify-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-normal shadow-xs/5 transition-colors",
        active
            ? "border-primary bg-accent"
            : "border-border bg-card hover:bg-accent/50"
    );
}

function DestinationRow(props: DestinationRowProps) {
    return (
        <Button
            type="button"
            variant="outline"
            data-slot="passkey-choice"
            class={rowClass(Boolean(props.active))}
            onClick={props.onSelect}
        >
            <Favicon
                siteUrl={props.uri ?? null}
                name={props.name}
                class="size-7 rounded-md"
            />
            <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-sm font-medium">{props.name}</span>
                <Show when={props.subtitle}>
                    <span class="truncate text-xs text-muted-foreground">
                        {props.subtitle}
                    </span>
                </Show>
            </span>
            <Show
                when={props.radio}
                fallback={
                    <Icon
                        icon={ChevronRight}
                        class="size-4 shrink-0 text-muted-foreground"
                    />
                }
            >
                <span
                    class={cn(
                        "size-3.5 shrink-0 rounded-full border",
                        props.active
                            ? "border-4 border-primary"
                            : "border-input"
                    )}
                />
            </Show>
        </Button>
    );
}

export function PasskeyPrompt(props: { id?: string }) {
    const id = props.id ?? new URLSearchParams(location.search).get("id") ?? "";
    const [data, setData] = createSignal<PendingPasskeyData | null>(null);
    const [loaded, setLoaded] = createSignal(false);
    const [selected, setSelected] = createSignal("");
    const [password, setPassword] = createSignal("");
    const [unlocking, setUnlocking] = createSignal(false);
    const [unlockError, setUnlockError] = createSignal<string | null>(null);

    if (id) {
        const port = browser.runtime.connect({ name: "passkey.ui" });
        port.onDisconnect.addListener(() => window.close());
        port.postMessage({ id });
        onCleanup(() => {
            try {
                port.disconnect();
            } catch {
                return;
            }
        });
    }

    function applyData(pending: PendingPasskeyData) {
        setData(pending);
        setSelected("");
        setUnlockError(null);
        setPassword("");
    }

    browser.runtime
        .sendMessage({ type: "passkey.pending", id })
        .then(
            (
                response: MessageResponse<PendingPasskeyData | null> | undefined
            ) => {
                const pending = response?.ok ? (response.data ?? null) : null;
                if (pending) applyData(pending);
                setLoaded(true);
            }
        )
        .catch(() => setLoaded(true));

    const createChoices = () => {
        const current = data();
        return current?.mode === "create" ? current.choices : [];
    };
    const getMatches = () => {
        const current = data();
        return current?.mode === "get" ? current.matches : [];
    };

    async function unlock() {
        const current = data();
        if (!current || unlocking() || !password()) return;
        setUnlocking(true);
        setUnlockError(null);
        try {
            const response = (await browser.runtime.sendMessage({
                type: "passkey.unlock",
                id,
                password: password(),
            })) as MessageResponse<PendingPasskeyData> | undefined;
            if (response?.ok && response.data) {
                applyData(response.data);
            } else if (
                response?.code === "bad-password" ||
                response?.code === "invalid-password"
            ) {
                setUnlockError(response.error || "Incorrect master password");
            } else {
                window.close();
            }
        } catch (error) {
            setUnlockError(
                error instanceof Error ? error.message : String(error)
            );
        } finally {
            setUnlocking(false);
        }
    }

    function decide(
        approved: boolean,
        extra?: { cipherId?: string; credentialId?: string }
    ) {
        if (!id) return;
        void browser.runtime
            .sendMessage({ type: "passkey.decide", id, approved, ...extra })
            .finally(() => window.close());
    }

    function submitCreate() {
        const current = data();
        if (!current || current.mode !== "create") return;
        decide(true, selected() ? { cipherId: selected() } : undefined);
    }

    return (
        <div class={PROMPT_PAGE_WRAPPER}>
            <Show
                when={data()}
                fallback={
                    <p class="text-sm text-muted-foreground">
                        {loaded() ? "Request expired" : ""}
                    </p>
                }
            >
                {(current) => (
                    <Show
                        when={!current().locked}
                        fallback={
                            <form
                                class="flex flex-col gap-2"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    void unlock();
                                }}
                            >
                                <h1>Unlock vault</h1>
                                <PasswordField
                                    label="Master password"
                                    name="password"
                                    value={password()}
                                    onValueChange={setPassword}
                                    autoComplete="current-password"
                                    required
                                />
                                <Show when={unlockError()}>
                                    {(message) => (
                                        <p
                                            class="text-xs text-destructive-foreground"
                                            role="alert"
                                        >
                                            {message()}
                                        </p>
                                    )}
                                </Show>
                                <div class="flex justify-end gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => decide(false)}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={unlocking() || !password()}
                                    >
                                        <Show when={unlocking()}>
                                            <Spinner class="size-3.5" />
                                        </Show>
                                        Unlock
                                    </Button>
                                </div>
                            </form>
                        }
                    >
                        <div class="flex flex-col gap-2">
                            <div class="flex flex-col gap-0.5">
                                <h1>
                                    {current().mode === "create"
                                        ? "Create passkey"
                                        : "Use passkey"}
                                </h1>
                                <p class="text-xs break-all text-muted-foreground">
                                    {current().host}
                                    {current().rpId !== current().host.split(":")[0]
                                        ? ` (${current().rpId})`
                                        : ""}
                                </p>
                            </div>

                            <Show when={current().mode === "create"}>
                                <div class="flex flex-col gap-1.5">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        class={rowClass(selected() === "")}
                                        onClick={() => setSelected("")}
                                    >
                                        <span class="flex size-7 shrink-0 items-center justify-center rounded-md border bg-card">
                                            <Icon
                                                icon={Plus}
                                                class="size-3.5"
                                            />
                                        </span>
                                        <span class="flex-1 text-sm font-medium">
                                            New login
                                        </span>
                                        <span
                                            class={cn(
                                                "size-3.5 shrink-0 rounded-full border",
                                                selected() === ""
                                                    ? "border-4 border-primary"
                                                    : "border-input"
                                            )}
                                        />
                                    </Button>
                                    <Show when={createChoices().length > 0}>
                                        <ScrollArea
                                            class="flex max-h-64 flex-col"
                                            scrollFade
                                        >
                                            <div class="flex flex-col gap-1.5">
                                                <For each={createChoices()}>
                                                    {(choice) => (
                                                        <DestinationRow
                                                            active={
                                                                selected() ===
                                                                choice.id
                                                            }
                                                            name={choice.name}
                                                            subtitle={
                                                                choice.username
                                                            }
                                                            uri={choice.uri}
                                                            radio
                                                            onSelect={() =>
                                                                setSelected(
                                                                    choice.id
                                                                )
                                                            }
                                                        />
                                                    )}
                                                </For>
                                            </div>
                                        </ScrollArea>
                                    </Show>
                                </div>
                            </Show>

                            <Show when={current().mode === "get"}>
                                <ScrollArea
                                    class="flex max-h-72 flex-col"
                                    scrollFade
                                >
                                    <div class="flex flex-col gap-1.5">
                                        <For each={getMatches()}>
                                            {(match) => (
                                                <DestinationRow
                                                    name={match.name}
                                                    subtitle={match.userName}
                                                    uri={match.uri}
                                                    onSelect={() =>
                                                        decide(true, {
                                                            credentialId:
                                                                match.credentialId,
                                                        })
                                                    }
                                                />
                                            )}
                                        </For>
                                    </div>
                                </ScrollArea>
                            </Show>

                            <div class="flex justify-end gap-2">
                                <Button
                                    variant="outline"
                                    onClick={() => decide(false)}
                                >
                                    Cancel
                                </Button>
                                <Show when={current().mode === "create"}>
                                    <Button onClick={submitCreate}>
                                        Create
                                    </Button>
                                </Show>
                            </div>
                        </div>
                    </Show>
                )}
            </Show>
        </div>
    );
}
