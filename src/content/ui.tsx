import { Listbox, ListboxItem } from "@ui-sdk/solid/listbox";
import { Popover, PopoverContent } from "@ui-sdk/solid/popover";
import { Fingerprint, WandSparkles } from "lucide";
import { For, Show, createMemo } from "solid-js";

import { faviconUrlForUri } from "@/lib/matching";
import type { IdentityMatch, LoginMatch } from "@/lib/types";
import { Icon } from "@/ui/components/icon";
import { ScrollArea } from "@/ui/components/scroll-area";
import { Favicon } from "@/ui/favicon";

import { SavePrompt } from "./SavePrompt";
import type { UiController } from "./state";

interface MenuRow {
    value: string;
    title: string;
    subtitle: string;
    faviconUrl?: string | null;
    siteUrl?: string | null;
    generate?: boolean;
    passkey?: boolean;
}

interface ContentUiProps {
    controller: UiController;
}

export function ContentUi(props: ContentUiProps) {
    const menu = props.controller.menu;

    const rows = createMemo<MenuRow[]>(() => {
        const current = menu();
        if (!current) return [];
        if (current.kind === "new-password") {
            return [
                {
                    value: "generate",
                    title: "Use strong password",
                    subtitle: "",
                    generate: true,
                },
            ];
        }
        const passkeyRows: MenuRow[] = (current.passkeys ?? []).map(
            (passkey) => ({
                value: `passkey:${passkey.requestId}:${passkey.credentialId}:${passkey.cipherId}`,
                title: passkey.name || passkey.rpName || "Passkey",
                subtitle: passkey.userName || passkey.rpName,
                faviconUrl: passkey.uri ? faviconUrlForUri(passkey.uri) : null,
                siteUrl: passkey.uri,
                passkey: true,
            })
        );
        if (current.kind === "login") {
            return [
                ...passkeyRows,
                ...(current.matches as LoginMatch[]).map((match) => ({
                    value: match.id,
                    title: match.name,
                    subtitle: match.username,
                    faviconUrl: match.faviconUrl ?? null,
                    siteUrl: match.siteUrl ?? null,
                })),
            ];
        }
        return [
            ...passkeyRows,
            ...(current.matches as IdentityMatch[]).map((match) => ({
                value: match.id,
                title: match.name,
                subtitle: match.identity.email,
            })),
        ];
    });

    return (
        <>
            <Popover
                open={Boolean(menu())}
                onOpenChange={(open) => {
                    if (!open) props.controller.closeMenu();
                }}
            >
                <Show when={menu()}>
                    {(current) => (
                        <PopoverContent
                            anchor={current().anchor}
                            side="bottom"
                            align="start"
                            sideOffset={4}
                            collisionPadding={8}
                            initialFocus="none"
                            class="pointer-events-auto relative z-50 w-72 max-w-popover overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg/5 transition duration-200 outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-(--radius-lg) before:shadow-xs data-ending-style:opacity-0 data-starting-style:scale-98 data-starting-style:opacity-0 dark:before:shadow-xs"
                        >
                            <ScrollArea
                                class="flex max-h-64 flex-col"
                                scrollFade
                            >
                                <Listbox
                                    value={null}
                                    activation="manual"
                                    onValueChange={(value) => {
                                        if (typeof value === "string") {
                                            props.controller.choose(value);
                                        }
                                    }}
                                    class="flex flex-col gap-0.5 outline-none"
                                >
                                    <For each={rows()}>
                                        {(row) => (
                                            <ListboxItem
                                                value={row.value}
                                                label={row.title}
                                                data-passkey={
                                                    row.passkey
                                                        ? "true"
                                                        : undefined
                                                }
                                                class="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 outline-none hover:bg-accent hover:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                                            >
                                                <Show
                                                    when={row.generate}
                                                    fallback={
                                                        <Favicon
                                                            url={
                                                                row.faviconUrl ??
                                                                null
                                                            }
                                                            siteUrl={
                                                                row.siteUrl ??
                                                                null
                                                            }
                                                            name={row.title}
                                                            class="size-7 rounded-md"
                                                        />
                                                    }
                                                >
                                                    <span class="flex size-7 shrink-0 items-center justify-center rounded-md border bg-card">
                                                        <Icon
                                                            icon={WandSparkles}
                                                            class="size-3.5"
                                                        />
                                                    </span>
                                                </Show>
                                                <span class="flex min-w-0 flex-1 flex-col">
                                                    <span class="truncate text-sm font-medium">
                                                        {row.title}
                                                    </span>
                                                    <Show when={row.subtitle}>
                                                        <span class="truncate text-xs text-muted-foreground">
                                                            {row.subtitle}
                                                        </span>
                                                    </Show>
                                                </span>
                                                <Show when={row.passkey}>
                                                    <Icon
                                                        icon={Fingerprint}
                                                        class="size-3.5 shrink-0 text-muted-foreground"
                                                    />
                                                </Show>
                                            </ListboxItem>
                                        )}
                                    </For>
                                </Listbox>
                            </ScrollArea>
                        </PopoverContent>
                    )}
                </Show>
            </Popover>

            <Show when={props.controller.save()}>
                {(pending) => (
                    <SavePrompt
                        pending={pending()}
                        onSave={() => void props.controller.saveNow()}
                        onDismiss={props.controller.dismissSave}
                    />
                )}
            </Show>
        </>
    );
}
