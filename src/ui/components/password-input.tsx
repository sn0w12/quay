import {
    PasswordInput as PrimitivePasswordInput,
    PasswordInputControl,
    PasswordInputToggle,
} from "@ui-sdk/solid/password-input";
import { Eye, EyeOff } from "lucide";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

import { Icon } from "./icon";

type Props = ComponentProps<typeof PrimitivePasswordInput> & {
    placeholder?: string;
    controlClass?: string;
    label?: string;
    id?: string;
};

export function PasswordInput(props: Props) {
    const rest = omit(
        props,
        "placeholder",
        "class",
        "controlClass",
        "label",
        "id"
    );
    return (
        <PrimitivePasswordInput
            {...rest}
            class={cn(
                "relative flex w-full items-center rounded-lg border border-input bg-background text-sm shadow-xs/5 ring-ring/24 transition-shadow not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:border-ring has-focus-visible:ring-[3px] has-disabled:opacity-64 has-aria-invalid:border-destructive/36 has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none dark:bg-input/32 dark:not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:has-aria-invalid:ring-destructive/24",
                props.class
            )}
        >
            <PasswordInputControl
                id={props.id}
                aria-label={props.label}
                placeholder={props.placeholder}
                class={cn(
                    "h-7.5 w-full min-w-0 rounded-[inherit] px-[calc(--spacing(3)-1px)] pe-9 leading-7.5 text-foreground outline-none [transition:background-color_5000000s_ease-in-out_0s] placeholder:text-muted-foreground/72 autofill:[-webkit-text-fill-color:var(--foreground)] disabled:cursor-not-allowed",
                    props.controlClass
                )}
            />
            <PasswordInputToggle
                aria-label="Show or hide password"
                class="absolute end-1.5 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
                {(state) => (
                    <Icon icon={state.visible ? EyeOff : Eye} class="size-4" />
                )}
            </PasswordInputToggle>
        </PrimitivePasswordInput>
    );
}
