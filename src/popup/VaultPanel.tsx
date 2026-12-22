import { ChevronRight, Fingerprint, Plus, Star } from "lucide";
import { For, Show, createMemo } from "solid-js";

import type { VaultItem } from "@/lib/types";
import { Button } from "@/ui/components/button";
import { Empty, EmptyTitle } from "@/ui/components/empty";
import { Icon } from "@/ui/components/icon";
import { ScrollArea } from "@/ui/components/scroll-area";
import { Favicon } from "@/ui/favicon";
import { SearchInput } from "@/ui/search-input";

import { itemMatches, itemSiteUrl, itemSubtitle, sortItems } from "./shared";

interface VaultPanelProps {
    items: VaultItem[];
    query: string;
    onQueryChange: (query: string) => void;
    onSelect: (id: string) => void;
    onAdd: () => void;
}

export function VaultPanel(props: VaultPanelProps) {
    const filtered = createMemo(() =>
        sortItems(props.items.filter((item) => itemMatches(item, props.query)))
    );

    return (
        <div class="flex flex-col gap-2 px-3 py-3">
            <div class="flex items-center gap-2">
                <SearchInput
                    value={props.query}
                    onValueChange={props.onQueryChange}
                    placeholder="Search"
                    aria-label="Search vault"
                />
                <Button
                    variant="outline"
                    size="icon"
                    aria-label="New item"
                    onClick={props.onAdd}
                >
                    <Icon icon={Plus} class="size-4" />
                </Button>
            </div>

            <Show
                when={props.items.length > 0}
                fallback={
                    <Empty class="py-8">
                        <EmptyTitle>No items</EmptyTitle>
                        <Button onClick={props.onAdd}>
                            <Icon icon={Plus} class="size-4" />
                            Add login
                        </Button>
                    </Empty>
                }
            >
                <Show
                    when={filtered().length > 0}
                    fallback={
                        <p class="py-8 text-center text-sm text-muted-foreground">
                            No matches
                        </p>
                    }
                >
                    <ScrollArea class="flex max-h-86.5 flex-col" scrollFade>
                        <div
                            class="flex flex-col gap-0.5"
                            data-slot="vault-list"
                        >
                            <For each={filtered()}>
                                {(item) => (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        data-slot="vault-row"
                                        class="group h-auto w-full justify-start gap-2.5 rounded-lg px-2 py-1.5 text-left font-normal transition-colors"
                                        onClick={() => props.onSelect(item.id)}
                                    >
                                        <Favicon
                                            siteUrl={itemSiteUrl(item)}
                                            name={item.name}
                                        />
                                        <span class="flex min-w-0 flex-1 flex-col">
                                            <span class="flex items-center gap-1 truncate text-sm font-medium">
                                                {item.name}
                                                <Show when={item.favorite}>
                                                    <Icon
                                                        icon={Star}
                                                        class="size-3 shrink-0 fill-warning text-warning"
                                                    />
                                                </Show>
                                                <Show
                                                    when={
                                                        (item.passkeys
                                                            ?.length ?? 0) > 0
                                                    }
                                                >
                                                    <span
                                                        class="inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 text-2xs leading-4 text-muted-foreground"
                                                        data-slot="passkey-badge"
                                                    >
                                                        <Icon
                                                            icon={Fingerprint}
                                                            class="size-3"
                                                        />
                                                        {item.passkeys?.length}
                                                    </span>
                                                </Show>
                                            </span>
                                            <Show when={itemSubtitle(item)}>
                                                <span class="truncate text-xs text-muted-foreground">
                                                    {itemSubtitle(item)}
                                                </span>
                                            </Show>
                                        </span>
                                        <Icon
                                            icon={ChevronRight}
                                            class="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                                        />
                                    </Button>
                                )}
                            </For>
                        </div>
                    </ScrollArea>
                </Show>
            </Show>
        </div>
    );
}
