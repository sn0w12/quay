import { Fingerprint, WandSparkles } from "lucide";
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import type { CardMatch, IdentityMatch, LoginMatch } from "@/lib/types";
import { Icon } from "@/ui/components/icon";
import { ScrollArea } from "@/ui/components/scroll-area";
import { Favicon } from "@/ui/favicon";

import { SecretText } from "./SecretText";
import { SavePrompt } from "./SavePrompt";
import type { UiController } from "./state";

interface MenuRow {
    value: string;
    title: string;
    subtitle: string;
    siteUrl?: string | null;
    generate?: boolean;
    passkey?: boolean;
}

interface ContentUiProps {
    controller: UiController;
}

const FIELD_CONTAINER_TAGS = new Set([
    "BODY",
    "HTML",
    "FORM",
    "FIELDSET",
    "DIALOG",
    "MAIN",
    "SECTION",
    "ARTICLE",
    "NAV",
    "HEADER",
    "FOOTER",
    "TABLE",
    "TBODY",
    "TR",
    "TD",
]);

function looksLikeFieldFrame(el: HTMLElement): boolean {
    const style = getComputedStyle(el);
    if (style.display === "contents" || style.display === "none") return false;
    const background = style.backgroundColor;
    const hasBackground =
        Boolean(background) &&
        background !== "transparent" &&
        background !== "rgba(0, 0, 0, 0)";
    const hasBorder = (["Top", "Right", "Bottom", "Left"] as const).some(
        (side) => {
            const width = parseFloat(style[`border${side}Width`]);
            const borderStyle = style[`border${side}Style`];
            return (
                width > 0 && borderStyle !== "none" && borderStyle !== "hidden"
            );
        }
    );
    const hasShadow = style.boxShadow !== "none" && style.boxShadow !== "";
    return hasBackground || hasBorder || hasShadow;
}

function visualFieldAnchor(input: HTMLInputElement): HTMLElement {
    const inputRect = input.getBoundingClientRect();
    if (inputRect.width <= 0 || inputRect.height <= 0) return input;
    let best: HTMLElement = input;
    let node = input.parentElement;
    for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
        if (FIELD_CONTAINER_TAGS.has(node.tagName)) break;
        if (
            node.querySelectorAll("input:not([type=hidden]), textarea, select")
                .length > 1
        ) {
            break;
        }
        const rect = node.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const contains =
            rect.left <= inputRect.left + 1 &&
            rect.right >= inputRect.right - 1 &&
            rect.top <= inputRect.top + 1 &&
            rect.bottom >= inputRect.bottom - 1;
        if (!contains) continue;
        if (
            rect.width > inputRect.width * 1.5 + 32 ||
            rect.height > inputRect.height * 2.5 + 24
        ) {
            continue;
        }
        if (!looksLikeFieldFrame(node)) continue;
        best = node;
    }
    return best;
}

interface MenuLayout {
    left: number;
    top: number;
    width: number;
    side: "top" | "bottom";
}

const COLLISION_PADDING = 8;
const SIDE_OFFSET = 4;

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), Math.max(min, max));
}

function computeMenuLayout(
    anchor: HTMLElement,
    menu: HTMLElement | undefined
): MenuLayout {
    const rect = anchor.getBoundingClientRect();
    const visual = window.visualViewport;
    const viewport = {
        x: visual?.offsetLeft ?? 0,
        y: visual?.offsetTop ?? 0,
        width: visual?.width ?? document.documentElement.clientWidth,
        height: visual?.height ?? document.documentElement.clientHeight,
    };
    const width = Math.min(
        rect.width,
        Math.max(0, viewport.width - COLLISION_PADDING * 2)
    );
    const height = menu?.offsetHeight ?? 0;
    const belowTop = rect.bottom + SIDE_OFFSET;
    const aboveTop = rect.top - height - SIDE_OFFSET;
    const belowOverflow = Math.max(
        0,
        belowTop + height - (viewport.y + viewport.height - COLLISION_PADDING)
    );
    const aboveOverflow = Math.max(
        0,
        viewport.y + COLLISION_PADDING - aboveTop
    );
    const side =
        belowOverflow > 0 && aboveOverflow < belowOverflow ? "top" : "bottom";
    const left = clamp(
        rect.x + rect.width / 2 - width / 2,
        viewport.x + COLLISION_PADDING,
        viewport.x + viewport.width - COLLISION_PADDING - width
    );
    const top = clamp(
        side === "top" ? aboveTop : belowTop,
        viewport.y + COLLISION_PADDING,
        viewport.y + viewport.height - COLLISION_PADDING - height
    );
    return { left, top, width, side };
}

function moveMenuFocus(
    event: KeyboardEvent,
    items: HTMLElement[],
    index: number
): void {
    event.preventDefault();
    event.stopPropagation();
    const offset = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex =
        index === -1
            ? offset > 0
                ? 0
                : items.length - 1
            : (index + offset + items.length) % items.length;
    items[nextIndex]?.focus();
}

function activateMenuItem(
    event: KeyboardEvent,
    target: HTMLElement | null,
    onChoose: (value: string) => void
): void {
    const item =
        target?.closest<HTMLElement>('[data-slot="listbox-item"]') ?? null;
    const value = item?.dataset.value;
    if (!value) return;
    event.preventDefault();
    event.stopPropagation();
    onChoose(value);
}

interface MenuPopupProps {
    anchor: HTMLInputElement;
    rows: MenuRow[];
    onChoose: (value: string) => void;
    onClose: () => void;
}

function MenuPopup(props: MenuPopupProps) {
    const field = createMemo(() => visualFieldAnchor(props.anchor));
    const [menuEl, setMenuEl] = createSignal<HTMLDivElement>();
    const [layout, setLayout] = createSignal<MenuLayout>(
        computeMenuLayout(field(), undefined)
    );

    createEffect(
        () => ({ el: menuEl(), anchor: field() }),
        ({ el, anchor }) => {
            if (!el) return;
            const update = () => setLayout(computeMenuLayout(anchor, el));
            update();
            const frame = requestAnimationFrame(update);
            const root = el.getRootNode();
            const shadowHost = root instanceof ShadowRoot ? root.host : null;
            const onPointerDown = (event: PointerEvent) => {
                const target = event.composedPath()[0] ?? event.target;
                if (target === shadowHost) return;
                if (
                    target instanceof Node &&
                    (el.contains(target) || props.anchor.contains(target))
                ) {
                    return;
                }
                props.onClose();
            };
            document.addEventListener("scroll", update, true);
            document.addEventListener("pointerdown", onPointerDown, true);
            window.addEventListener("resize", update);
            window.visualViewport?.addEventListener("resize", update);
            window.visualViewport?.addEventListener("scroll", update);
            const resize =
                typeof ResizeObserver === "undefined"
                    ? null
                    : new ResizeObserver(update);
            resize?.observe(el);
            resize?.observe(anchor);
            return () => {
                cancelAnimationFrame(frame);
                document.removeEventListener("scroll", update, true);
                document.removeEventListener(
                    "pointerdown",
                    onPointerDown,
                    true
                );
                window.removeEventListener("resize", update);
                window.visualViewport?.removeEventListener("resize", update);
                window.visualViewport?.removeEventListener("scroll", update);
                resize?.disconnect();
            };
        }
    );

    function onKeyDown(event: KeyboardEvent) {
        if (!event.isTrusted) return;
        const el = menuEl();
        if (!el) return;
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            props.onClose();
            props.anchor.focus({ preventScroll: true });
            return;
        }
        const items = Array.from(
            el.querySelectorAll<HTMLElement>('[data-slot="listbox-item"]')
        );
        if (items.length === 0) return;
        const target = event.target as HTMLElement | null;
        const index = target ? items.indexOf(target) : -1;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            moveMenuFocus(event, items, index);
            return;
        }
        if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            event.stopPropagation();
            items[event.key === "Home" ? 0 : items.length - 1]?.focus();
            return;
        }
        if (event.key === "Enter" || event.key === " ") {
            activateMenuItem(event, target, props.onChoose);
        }
    }

    return (
        <div
            ref={setMenuEl}
            data-slot="popover-content"
            data-side={layout().side}
            role="dialog"
            onKeyDown={onKeyDown}
            class={`pointer-events-auto fixed z-50 overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg/5 outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-(--radius-lg) before:shadow-xs dark:before:shadow-xs ${
                layout().side === "bottom" ? "origin-top" : "origin-bottom"
            } animate-popover-enter motion-reduce:animate-none`}
            style={{
                left: `${layout().left}px`,
                top: `${layout().top}px`,
                width: `${layout().width}px`,
            }}
        >
            <ScrollArea class="flex max-h-64 flex-col" scrollFade>
                <div role="listbox" class="flex flex-col gap-0.5 outline-none">
                    <For each={props.rows}>
                        {(row) => (
                            <button
                                type="button"
                                role="option"
                                aria-selected="false"
                                data-slot="listbox-item"
                                data-value={row.value}
                                data-passkey={row.passkey ? "true" : undefined}
                                class="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground"
                                onClick={() => props.onChoose(row.value)}
                            >
                                <Show
                                    when={row.generate}
                                    fallback={
                                        <Favicon
                                            siteUrl={row.siteUrl ?? null}
                                            name={row.title}
                                            inline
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
                                    <SecretText
                                        value={row.title}
                                        class="truncate text-sm font-medium"
                                    />
                                    <Show when={row.subtitle}>
                                        <SecretText
                                            value={row.subtitle}
                                            class="truncate text-xs text-muted-foreground"
                                        />
                                    </Show>
                                </span>
                                <Show when={row.passkey}>
                                    <Icon
                                        icon={Fingerprint}
                                        class="size-3.5 shrink-0 text-muted-foreground"
                                    />
                                </Show>
                            </button>
                        )}
                    </For>
                </div>
            </ScrollArea>
        </div>
    );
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
                    siteUrl: match.siteUrl ?? null,
                })),
            ];
        }
        if (current.kind === "card") {
            return [
                ...passkeyRows,
                ...(current.matches as CardMatch[]).map((match) => ({
                    value: match.id,
                    title: match.name,
                    subtitle: match.summary,
                })),
            ];
        }
        return [
            ...passkeyRows,
            ...(current.matches as IdentityMatch[]).map((match) => ({
                value: match.id,
                title: match.name,
                subtitle: match.email,
            })),
        ];
    });

    return (
        <>
            <Show when={menu()}>
                {(current) => (
                    <MenuPopup
                        anchor={current().anchor}
                        rows={rows()}
                        onChoose={(value) => props.controller.choose(value)}
                        onClose={props.controller.closeMenu}
                    />
                )}
            </Show>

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
