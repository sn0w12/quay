import { Check, Copy } from "lucide";
import { Show, createSignal, onCleanup } from "solid-js";

import { copyText } from "@/lib/clipboard";

import {
    Button,
    type ButtonSize,
    type ButtonVariant,
} from "./components/button";
import { Icon } from "./components/icon";

interface CopyButtonProps {
    value: string;
    label: string;
    variant?: ButtonVariant;
    size?: ButtonSize;
    showText?: boolean;
    class?: string;
    onCopy?: () => void;
}

export function CopyButton(props: CopyButtonProps) {
    const [copied, setCopied] = createSignal(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
        if (timer) clearTimeout(timer);
    });

    async function handleCopy() {
        if (!props.value) return;
        const ok = await copyText(props.value);
        if (!ok) return;
        props.onCopy?.();
        setCopied(true);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => setCopied(false), 1500);
    }

    return (
        <Button
            variant={props.variant ?? "ghost"}
            size={props.size ?? "icon-sm"}
            aria-label={copied() ? "Copied" : props.label}
            class={props.class}
            disabled={!props.value}
            onClick={() => void handleCopy()}
        >
            <Icon icon={copied() ? Check : Copy} class="size-3.5" />
            <Show when={props.showText}>
                <span>{copied() ? "Copied" : props.label}</span>
            </Show>
        </Button>
    );
}
