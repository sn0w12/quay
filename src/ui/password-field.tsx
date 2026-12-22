import { Show } from "solid-js";

import { Field, FieldDescription, FieldLabel } from "./components/field";
import { PasswordInput } from "./components/password-input";

interface PasswordFieldProps {
    label: string;
    value: string;
    onValueChange: (value: string) => void;
    name: string;
    placeholder?: string;
    autoComplete?: "current-password" | "new-password" | "off" | (string & {});
    description?: string;
    required?: boolean;
    class?: string;
}

export function PasswordField(props: PasswordFieldProps) {
    return (
        <Field name={props.name} class={props.class}>
            <FieldLabel>{props.label}</FieldLabel>
            <PasswordInput
                value={props.value}
                onValueChange={props.onValueChange}
                name={props.name}
                autoComplete={props.autoComplete ?? "current-password"}
                placeholder={props.placeholder}
                required={props.required}
            />
            <Show when={props.description}>
                <FieldDescription>{props.description}</FieldDescription>
            </Show>
        </Field>
    );
}
