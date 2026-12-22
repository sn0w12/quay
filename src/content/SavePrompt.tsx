import { TriangleAlert, X } from "lucide";
import { Show } from "solid-js";

import { Button } from "@/ui/components/button";
import { Icon } from "@/ui/components/icon";
import { Spinner } from "@/ui/components/spinner";

import { SecretText } from "./SecretText";
import type { SaveState } from "./state";

interface SavePromptProps {
    pending: SaveState;
    onSave: () => void;
    onDismiss: () => void;
}

export function SavePrompt(props: SavePromptProps) {
    const pending = () => props.pending;
    const done = () => pending().saved;
    const busy = () => pending().saving || pending().saved;
    const update = () => pending().mode === "update";
    const account = () =>
        pending().username
            ? `${pending().name} · ${pending().username}`
            : pending().name;

    return (
        <div
            data-slot="save-prompt"
            class="pointer-events-auto fixed right-4 bottom-4 w-72 max-w-toast rounded-xl border border-input bg-popover p-3 text-popover-foreground shadow-lg"
            role="dialog"
            aria-label="Save password"
        >
            <div class="flex items-start gap-2.5">
                <div class="flex min-w-0 flex-1 flex-col">
                    <span class="truncate text-sm font-semibold">
                        {done()
                            ? update()
                                ? "Password updated"
                                : "Saved"
                            : update()
                              ? "Update password?"
                              : "Save password?"}
                    </span>
                    <SecretText
                        value={account()}
                        class="truncate text-xs text-muted-foreground"
                    />
                </div>
                <Button
                    variant="ghost"
                    size="icon-xs"
                    class="-me-1 -mt-1 shrink-0"
                    aria-label="Close"
                    disabled={busy()}
                    onClick={props.onDismiss}
                >
                    <Icon icon={X} class="size-3.5" />
                </Button>
            </div>

            <Show when={pending().error}>
                {(message) => (
                    <div class="mt-2 flex items-start gap-1.5 rounded-lg border border-destructive/32 bg-destructive/4 px-2 py-1.5 text-xs text-destructive-foreground">
                        <Icon
                            icon={TriangleAlert}
                            class="mt-0.5 size-3.5 shrink-0"
                        />
                        <SecretText value={message()} />
                    </div>
                )}
            </Show>

            <Show when={!done()}>
                <div class="mt-3 flex justify-end gap-2">
                    <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy()}
                        onClick={props.onDismiss}
                    >
                        Dismiss
                    </Button>
                    <Button size="sm" disabled={busy()} onClick={props.onSave}>
                        <Show when={pending().saving}>
                            <Spinner class="size-3.5" />
                        </Show>
                        {pending().saving
                            ? "Saving…"
                            : update()
                              ? "Update"
                              : "Save"}
                    </Button>
                </div>
            </Show>
        </div>
    );
}
