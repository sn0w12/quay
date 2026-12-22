import type { JSX } from "@solidjs/web";
import { cva, type VariantProps } from "class-variance-authority";
import { omit } from "solid-js";

import { cn } from "@/lib/cn";

export const alertVariants = cva(
    "relative grid w-full items-start gap-x-2 gap-y-0.5 rounded-xl border px-3.5 py-3 text-sm text-card-foreground has-data-[slot=alert-action]:grid-cols-[1fr_auto] has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-2 has-[>svg]:has-data-[slot=alert-action]:grid-cols-[calc(var(--spacing)*4)_1fr_auto] [&>svg]:h-lh [&>svg]:w-4",
    {
        defaultVariants: {
            variant: "default",
        },
        variants: {
            variant: {
                default:
                    "bg-transparent dark:bg-input/32 [&>svg]:text-muted-foreground",
                error: "border-destructive/32 bg-destructive/4 [&>svg]:text-destructive",
                info: "border-info/32 bg-info/4 [&>svg]:text-info",
                success: "border-success/32 bg-success/4 [&>svg]:text-success",
                warning: "border-warning/32 bg-warning/4 [&>svg]:text-warning",
            },
        },
    }
);

export function Alert(
    props: JSX.HTMLAttributes<HTMLDivElement> &
        VariantProps<typeof alertVariants>
) {
    return (
        <div
            role="alert"
            data-slot="alert"
            {...omit(props, "class", "variant")}
            class={cn(alertVariants({ variant: props.variant }), props.class)}
        />
    );
}

export function AlertTitle(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="alert-title"
            {...props}
            class={cn("font-medium [svg~&]:col-start-2", props.class)}
        />
    );
}

export function AlertDescription(props: JSX.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="alert-description"
            {...props}
            class={cn(
                "flex flex-col gap-2.5 text-muted-foreground [svg~&]:col-start-2",
                props.class
            )}
        />
    );
}
