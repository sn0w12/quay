import { ChevronRight, Fingerprint, Plus, Star } from "lucide";
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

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
    initialScrollTop?: number;
    onScrollTopChange?: (top: number) => void;
    onQueryChange: (query: string) => void;
    onSelect: (id: string) => void;
    onAdd: () => void;
}

const ROW_PITCH_REM = 3.125;
const OVERSCAN = 6;
const DEFAULT_ROOT_PX = 16;

export function VaultPanel(props: VaultPanelProps) {
    const filtered = createMemo(() =>
        sortItems(props.items.filter((item) => itemMatches(item, props.query)))
    );
    const indexById = createMemo(
        () => new Map(filtered().map((item, index) => [item.id, index]))
    );
    const [scrollTop, setScrollTop] = createSignal(0);
    const [viewportHeight, setViewportHeight] = createSignal(0);
    const [pitch, setPitch] = createSignal(ROW_PITCH_REM * DEFAULT_ROOT_PX);
    const range = createMemo(() => {
        const count = filtered().length;
        const rowPitch = pitch();
        if (count === 0 || rowPitch <= 0) return { start: 0, end: 0 };
        const start = Math.max(
            0,
            Math.floor(scrollTop() / rowPitch) - OVERSCAN
        );
        const end = Math.min(
            count,
            Math.ceil((scrollTop() + viewportHeight()) / rowPitch) + OVERSCAN
        );
        return { start, end };
    });
    const visible = createMemo(() =>
        filtered().slice(range().start, range().end)
    );
    const [listEl, setListEl] = createSignal<HTMLDivElement>();
    let viewportEl: HTMLElement | null = null;
    let frame = 0;

    createEffect(
        () => listEl(),
        (el) => {
            if (!el) return;
            const viewport = el.closest(
                '[data-slot="scroll-area-viewport"]'
            ) as HTMLElement | null;
            if (!viewport) return;
            viewportEl = viewport;
            const rootPx =
                parseFloat(
                    getComputedStyle(document.documentElement).fontSize
                ) || DEFAULT_ROOT_PX;
            setPitch(ROW_PITCH_REM * rootPx);
            setViewportHeight(viewport.clientHeight);
            const restoreTop = Math.max(0, props.initialScrollTop ?? 0);
            if (restoreTop > 0) {
                viewport.scrollTop = restoreTop;
            }
            setScrollTop(viewport.scrollTop);
            props.onScrollTopChange?.(viewport.scrollTop);
            const onScroll = () => {
                if (frame) return;
                frame = requestAnimationFrame(() => {
                    frame = 0;
                    setScrollTop(viewport.scrollTop);
                    props.onScrollTopChange?.(viewport.scrollTop);
                });
            };
            viewport.addEventListener("scroll", onScroll, { passive: true });
            const resize =
                typeof ResizeObserver === "undefined"
                    ? null
                    : new ResizeObserver(() => {
                          setViewportHeight(viewport.clientHeight);
                      });
            resize?.observe(viewport);
            return () => {
                props.onScrollTopChange?.(viewport.scrollTop);
                viewport.removeEventListener("scroll", onScroll);
                resize?.disconnect();
                if (frame) cancelAnimationFrame(frame);
            };
        }
    );

    let previousQuery = props.query;
    createEffect(
        () => props.query,
        (query) => {
            if (query === previousQuery) return;
            previousQuery = query;
            viewportEl?.scrollTo({ top: 0 });
            setScrollTop(0);
            props.onScrollTopChange?.(0);
        }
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
                            ref={setListEl}
                            class="relative"
                            style={{
                                height: `${filtered().length * ROW_PITCH_REM}rem`,
                            }}
                            data-slot="vault-list"
                        >
                            <For each={visible()}>
                                {(item) => {
                                    const top = () =>
                                        (indexById().get(item.id) ?? 0) *
                                        ROW_PITCH_REM;
                                    return (
                                        <div
                                            class="absolute inset-x-0"
                                            style={{ top: `${top()}rem` }}
                                        >
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                data-slot="vault-row"
                                                class="group h-12 w-full shrink-0 justify-start gap-2.5 rounded-lg px-2 py-1.5 text-left font-normal transition-colors"
                                                onClick={() =>
                                                    props.onSelect(item.id)
                                                }
                                            >
                                                <Favicon
                                                    siteUrl={itemSiteUrl(item)}
                                                    name={item.name}
                                                />
                                                <span class="flex min-w-0 flex-1 flex-col">
                                                    <span class="flex items-center gap-1 truncate text-sm font-medium">
                                                        {item.name}
                                                        <Show
                                                            when={item.favorite}
                                                        >
                                                            <Icon
                                                                icon={Star}
                                                                class="size-3 shrink-0 fill-warning text-warning"
                                                            />
                                                        </Show>
                                                        <Show
                                                            when={
                                                                (item.passkeys
                                                                    ?.length ??
                                                                    0) > 0
                                                            }
                                                        >
                                                            <span
                                                                class="inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 text-2xs leading-4 text-muted-foreground"
                                                                data-slot="passkey-badge"
                                                            >
                                                                <Icon
                                                                    icon={
                                                                        Fingerprint
                                                                    }
                                                                    class="size-3"
                                                                />
                                                                {
                                                                    item
                                                                        .passkeys
                                                                        ?.length
                                                                }
                                                            </span>
                                                        </Show>
                                                    </span>
                                                    <Show
                                                        when={itemSubtitle(
                                                            item
                                                        )}
                                                    >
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
                                        </div>
                                    );
                                }}
                            </For>
                        </div>
                    </ScrollArea>
                </Show>
            </Show>
        </div>
    );
}
