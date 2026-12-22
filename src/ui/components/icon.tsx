import { Dynamic } from "@solidjs/web";
import type { IconNode } from "lucide";
import { For } from "solid-js";

interface IconProps {
    icon: IconNode;
    class?: string;
    strokeWidth?: number;
    label?: string;
}

export function Icon(props: IconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width={props.strokeWidth ?? 2}
            stroke-linecap="round"
            stroke-linejoin="round"
            role={props.label ? "img" : undefined}
            aria-label={props.label}
            aria-hidden={props.label ? undefined : "true"}
            class={props.class ?? "size-4 shrink-0"}
        >
            <For each={props.icon}>
                {(item) => {
                    const [tag, attrs] = item;
                    return <Dynamic component={tag} {...attrs} />;
                }}
            </For>
        </svg>
    );
}
