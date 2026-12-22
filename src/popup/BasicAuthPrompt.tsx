import { For, Show, createSignal, onCleanup } from "solid-js";
import { browser } from "wxt/browser";

import type { PendingBasicAuthData } from "@/background/basicAuthApproval";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/components/button";
import { ScrollArea } from "@/ui/components/scroll-area";
import { Favicon } from "@/ui/favicon";

interface MessageResponse<T> {
    ok?: boolean;
    data?: T;
}

function rowClass(active: boolean): string {
    return cn(
        "flex h-auto w-full shrink-0 items-center justify-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-normal shadow-xs/5 transition-colors",
        active
            ? "border-primary bg-accent"
            : "border-border bg-card hover:bg-accent/50"
    );
}

export function BasicAuthPrompt(props: { id?: string }) {
    const id =
        props.id ?? new URLSearchParams(location.search).get("basicAuth") ?? "";
    const [data, setData] = createSignal<PendingBasicAuthData | null>(null);
    const [loaded, setLoaded] = createSignal(false);
    const [selected, setSelected] = createSignal("");

    if (id) {
        const port = browser.runtime.connect({ name: "basicAuth.ui" });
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

    function applyData(pending: PendingBasicAuthData) {
        setData(pending);
        setSelected(pending.choices[0]?.id ?? "");
    }

    browser.runtime
        .sendMessage({ type: "basicAuth.pending", id })
        .then(
            (
                response:
                    | MessageResponse<PendingBasicAuthData | null>
                    | undefined
            ) => {
                const pending = response?.ok ? (response.data ?? null) : null;
                if (pending) applyData(pending);
                setLoaded(true);
            }
        )
        .catch(() => setLoaded(true));

    function decide(approved: boolean, cipherId?: string) {
        if (!id) return;
        void browser.runtime
            .sendMessage({
                type: "basicAuth.decide",
                id,
                approved,
                cipherId,
            })
            .finally(() => window.close());
    }

    return (
        <div
            class="flex w-full flex-col gap-4 p-5"
            data-slot="basic-auth-prompt"
        >
            <Show
                when={data()}
                fallback={
                    <p class="text-sm text-muted-foreground">
                        {loaded() ? "Request expired" : ""}
                    </p>
                }
            >
                {(current) => (
                    <div class="flex flex-col gap-4">
                        <div class="flex flex-col gap-1">
                            <h1 class="text-base font-semibold">
                                Use saved login?
                            </h1>
                            <p class="text-xs text-muted-foreground">
                                {current().host} is requesting HTTP Basic
                                authentication.
                            </p>
                        </div>
                        <ScrollArea class="flex max-h-64 flex-col" scrollFade>
                            <div class="flex flex-col gap-1.5">
                                <For each={current().choices}>
                                    {(choice) => (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            data-slot="basic-auth-choice"
                                            class={rowClass(
                                                selected() === choice.id
                                            )}
                                            onClick={() =>
                                                setSelected(choice.id)
                                            }
                                        >
                                            <Favicon
                                                siteUrl={choice.siteUrl}
                                                name={choice.name}
                                                class="size-7 rounded-md"
                                            />
                                            <span class="flex min-w-0 flex-1 flex-col">
                                                <span class="truncate text-sm font-medium">
                                                    {choice.name}
                                                </span>
                                                <span class="truncate text-xs text-muted-foreground">
                                                    {choice.username}
                                                </span>
                                            </span>
                                            <span
                                                class={cn(
                                                    "size-3.5 shrink-0 rounded-full border",
                                                    selected() === choice.id
                                                        ? "border-4 border-primary"
                                                        : "border-input"
                                                )}
                                            />
                                        </Button>
                                    )}
                                </For>
                            </div>
                        </ScrollArea>
                        <div class="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => decide(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                disabled={!selected()}
                                onClick={() => decide(true, selected())}
                            >
                                Use login
                            </Button>
                        </div>
                    </div>
                )}
            </Show>
        </div>
    );
}
