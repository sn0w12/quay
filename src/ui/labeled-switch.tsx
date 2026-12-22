import { Show, createUniqueId } from "solid-js";

import { Switch } from "./components/switch";

interface Props {
    label: string;
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    id?: string;
    description?: string;
}

export function LabeledSwitch(props: Props) {
    const id = props.id ?? createUniqueId();
    return (
        <div class="flex items-center justify-between gap-3 py-1">
            <label for={id} class="flex min-w-0 flex-col">
                <span class="text-sm font-medium text-foreground">
                    {props.label}
                </span>
                <Show when={props.description}>
                    <span class="text-xs text-muted-foreground">
                        {props.description}
                    </span>
                </Show>
            </label>
            <Switch
                id={id}
                checked={props.checked}
                onCheckedChange={(next) => props.onCheckedChange(Boolean(next))}
            />
        </div>
    );
}
