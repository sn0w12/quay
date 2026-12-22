import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";

import { cn } from "@/lib/cn";

export function Card(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card"
            {...omit(props, "class")}
            class={cn(
                "relative flex flex-col rounded-2xl border bg-card text-card-foreground shadow-xs/5 not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
                props.class
            )}
        />
    );
}

export function CardHeader(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card-header"
            {...omit(props, "class")}
            class={cn(
                "grid auto-rows-min grid-rows-[auto_auto] items-start gap-1.5 p-6 in-[[data-slot=card]:has(>[data-slot=card-panel])]:pb-4 has-data-[slot=card-action]:grid-cols-[1fr_auto]",
                props.class
            )}
        />
    );
}

export function CardTitle(props: JSX.HTMLAttributes<HTMLHeadingElement>) {
    return (
        <h3
            data-slot="card-title"
            {...omit(props, "class")}
            class={cn(
                "font-heading text-lg leading-none font-semibold",
                props.class
            )}
        />
    );
}

export function CardDescription(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card-description"
            {...omit(props, "class")}
            class={cn("text-sm text-muted-foreground", props.class)}
        />
    );
}

export function CardAction(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card-action"
            {...omit(props, "class")}
            class={cn(
                "col-start-2 row-span-2 row-start-1 inline-flex self-start justify-self-end",
                props.class
            )}
        />
    );
}

export function CardPanel(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card-panel"
            {...omit(props, "class")}
            class={cn(
                "flex-1 p-6 in-[[data-slot=card]:has(>[data-slot=card-footer]:not(.border-t))]:pb-0 in-[[data-slot=card]:has(>[data-slot=card-header]:not(.border-b))]:pt-0",
                props.class
            )}
        />
    );
}

export function CardFooter(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="card-footer"
            {...omit(props, "class")}
            class={cn(
                "flex items-center p-6 in-[[data-slot=card]:has(>[data-slot=card-panel])]:pt-4",
                props.class
            )}
        />
    );
}

export { CardPanel as CardContent };
