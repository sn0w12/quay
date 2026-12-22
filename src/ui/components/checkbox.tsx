import {
    Checkbox as PrimitiveCheckbox,
    CheckboxIndicator,
    type CheckedState,
} from "@ui-sdk/solid/checkbox";
import { Check } from "lucide";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

import { Icon } from "./icon";

type Props = Omit<ComponentProps<typeof PrimitiveCheckbox>, "children"> & {
    class?: string;
};

export function Checkbox(props: Props) {
    return (
        <PrimitiveCheckbox
            {...omit(props, "class")}
            class={cn(
                "relative inline-flex size-4 shrink-0 items-center justify-center rounded-[.25rem] border border-input bg-background shadow-xs/5 ring-ring transition-shadow outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[3px] not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-background aria-invalid:border-destructive/36 focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/48 data-disabled:cursor-not-allowed data-disabled:opacity-64 dark:not-data-checked:bg-input/32 dark:not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:aria-invalid:ring-destructive/24 [[data-disabled],[data-checked],[aria-invalid]]:shadow-none",
                props.class
            )}
        >
            <CheckboxIndicator class="absolute -inset-px flex items-center justify-center rounded-[.25rem] text-primary-foreground data-checked:bg-primary data-indeterminate:text-foreground data-unchecked:hidden">
                <Icon icon={Check} class="size-3" strokeWidth={3} />
            </CheckboxIndicator>
        </PrimitiveCheckbox>
    );
}

export type { CheckedState };
