import { Textarea as PrimitiveTextarea } from "@ui-sdk/solid/textarea";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

export function Textarea(props: ComponentProps<typeof PrimitiveTextarea>) {
    return (
        <span
            class={cn(
                "relative inline-grid w-full rounded-lg border border-input bg-background text-sm shadow-xs/5 ring-ring/24 transition-shadow not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:has-not-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:border-ring has-focus-visible:ring-[3px] has-disabled:opacity-64 has-aria-invalid:border-destructive/36 has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none dark:bg-input/32 dark:not-has-disabled:has-not-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:has-aria-invalid:ring-destructive/24",
                props.class
            )}
            data-size="default"
            data-slot="textarea-control"
        >
            <PrimitiveTextarea
                {...omit(props, "class")}
                class="field-sizing-content min-h-16.5 w-full resize-none rounded-[inherit] px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(1)-1px)] text-foreground outline-none placeholder:text-muted-foreground/72"
            />
        </span>
    );
}
