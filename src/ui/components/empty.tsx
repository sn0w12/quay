import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";

import { cn } from "@/lib/cn";

export function Empty(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="empty"
            {...omit(props, "class")}
            class={cn(
                "flex min-w-0 flex-1 flex-col items-center justify-center gap-6 px-6 py-12 text-center text-balance",
                props.class
            )}
        />
    );
}

export function EmptyTitle(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="empty-title"
            {...props}
            class={cn("font-heading text-xl font-bold", props.class)}
        />
    );
}
