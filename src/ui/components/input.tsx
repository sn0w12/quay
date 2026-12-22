import { Input as PrimitiveInput } from "@ui-sdk/solid/input";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

const inputClassName = cn(
    "h-7.5 w-full min-w-0 rounded-[inherit] bg-transparent px-[calc(--spacing(3)-1px)] leading-7.5 text-foreground outline-none [transition:background-color_5000000s_ease-in-out_0s] placeholder:text-muted-foreground/72 autofill:[-webkit-text-fill-color:var(--foreground)]",
    "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none"
);

type Props = ComponentProps<typeof PrimitiveInput> & {
    unstyled?: boolean;
};

export function Input(props: Props) {
    const unstyled = () => props.unstyled ?? false;
    return (
        <span
            class={
                cn(
                    !unstyled() &&
                        "relative inline-flex w-full rounded-lg border border-input bg-background text-sm shadow-xs/5 ring-ring/24 transition-shadow not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] has-autofill:bg-foreground/4 has-focus-visible:border-ring has-focus-visible:ring-[3px] has-disabled:opacity-64 has-aria-invalid:border-destructive/36 has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none dark:bg-input/32 dark:not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:has-autofill:bg-foreground/8 dark:has-aria-invalid:ring-destructive/24",
                    props.class
                ) || undefined
            }
            data-size="default"
            data-slot="input-control"
        >
            <PrimitiveInput
                {...omit(props, "class", "unstyled")}
                class={inputClassName}
                data-slot="input"
            />
        </span>
    );
}
