import { LoaderCircle } from "lucide";

import { cn } from "@/lib/cn";

import { Icon } from "./icon";

export function Spinner(props: { class?: string; label?: string }) {
    return (
        <Icon
            icon={LoaderCircle}
            class={cn("size-4 animate-spin", props.class)}
            label={props.label}
        />
    );
}
