import {
    Field as PrimitiveField,
    FieldDescription as PrimitiveFieldDescription,
    FieldError as PrimitiveFieldError,
    FieldLabel as PrimitiveFieldLabel,
} from "@ui-sdk/solid/field";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

export function Field(props: ComponentProps<typeof PrimitiveField>) {
    return (
        <PrimitiveField
            {...omit(props, "class")}
            class={cn("flex flex-col items-start gap-2", props.class)}
        />
    );
}

export function FieldLabel(props: ComponentProps<typeof PrimitiveFieldLabel>) {
    return (
        <PrimitiveFieldLabel
            {...omit(props, "class")}
            class={cn(
                "inline-flex items-center gap-2 text-sm/4 font-medium text-foreground data-disabled:opacity-64",
                props.class
            )}
        />
    );
}

export function FieldDescription(
    props: ComponentProps<typeof PrimitiveFieldDescription>
) {
    return (
        <PrimitiveFieldDescription
            {...omit(props, "class")}
            class={cn("text-xs text-muted-foreground", props.class)}
        />
    );
}

export function FieldError(props: ComponentProps<typeof PrimitiveFieldError>) {
    return (
        <PrimitiveFieldError
            {...omit(props, "class")}
            class={cn("text-xs text-destructive-foreground", props.class)}
        />
    );
}
