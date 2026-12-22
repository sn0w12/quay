import type { JSX } from "@solidjs/web";
import {
    Dialog as PrimitiveDialog,
    DialogBackdrop as PrimitiveBackdrop,
    DialogContent as PrimitiveContent,
    DialogDescription as PrimitiveDescription,
    DialogTitle as PrimitiveTitle,
} from "@ui-sdk/solid/dialog";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

import { ScrollArea } from "./scroll-area";

export const Dialog = PrimitiveDialog;

export function DialogBackdrop(
    props: ComponentProps<typeof PrimitiveBackdrop>
) {
    return (
        <PrimitiveBackdrop
            {...omit(props, "class")}
            class={cn(
                "fixed inset-0 z-50 bg-black/32 backdrop-blur-sm transition-all duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-[-webkit-touch-callout:none]:absolute",
                props.class
            )}
        />
    );
}

const popupClass =
    "fixed top-1/2 left-1/2 z-50 flex max-h-[85vh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-popover not-dark:bg-clip-padding text-popover-foreground opacity-[calc(1-var(--nested-dialogs))] shadow-lg/5 outline-none transition-[scale,opacity,translate] duration-200 ease-in-out will-change-transform before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:opacity-0 data-starting-style:opacity-0 sm:scale-[calc(1-0.1*var(--nested-dialogs))] sm:data-ending-style:scale-98 sm:data-starting-style:scale-98 motion-reduce:transition-opacity dark:before:shadow-[0_-1px_--theme(--color-white/6%)]";

export function DialogContent(props: ComponentProps<typeof PrimitiveContent>) {
    const render = (state: unknown) =>
        typeof props.children === "function"
            ? (props.children as (value: unknown) => JSX.Element)(state)
            : props.children;
    return (
        <PrimitiveContent
            {...omit(props, "class", "children")}
            class={cn(popupClass, props.class)}
        >
            {(state: unknown) => (
                <ScrollArea class="flex min-h-0 flex-auto flex-col" scrollFade>
                    <div class="flex flex-col gap-4 p-5">{render(state)}</div>
                </ScrollArea>
            )}
        </PrimitiveContent>
    );
}

export function DialogTitle(props: ComponentProps<typeof PrimitiveTitle>) {
    return (
        <PrimitiveTitle
            {...omit(props, "class")}
            class={cn(
                "font-heading text-xl leading-none font-bold",
                props.class
            )}
        />
    );
}

export function DialogDescription(
    props: ComponentProps<typeof PrimitiveDescription>
) {
    return (
        <PrimitiveDescription
            {...omit(props, "class")}
            class={cn("text-sm text-muted-foreground", props.class)}
        />
    );
}
