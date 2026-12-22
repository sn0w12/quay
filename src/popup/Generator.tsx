import { ChevronRight, History, RefreshCw } from "lucide";
import { For, Show, createMemo, createSignal, onCleanup } from "solid-js";

import {
    DEFAULT_GENERATOR_OPTIONS,
    GENERATOR_LIMITS,
    estimateStrength,
    generatePassword,
    normalizeGeneratorOptions,
    type GeneratorHistoryEntry,
    type GeneratorOptions,
} from "@/lib/generator";
import {
    loadGeneratorHistory,
    loadGeneratorOptions,
    recordGeneratorPassword,
    saveGeneratorOptions,
} from "@/lib/generatorStore";
import { Badge } from "@/ui/components/badge";
import { Button } from "@/ui/components/button";
import { Card } from "@/ui/components/card";
import { Icon } from "@/ui/components/icon";
import { ScrollArea } from "@/ui/components/scroll-area";
import { NumberSlider } from "@/ui/components/slider";
import { CopyButton } from "@/ui/copy-button";
import { LabeledSwitch } from "@/ui/labeled-switch";

import { formatRelative, PAGE_WRAPPER } from "./shared";

type FlagKey =
    | "lowercase"
    | "uppercase"
    | "numbers"
    | "symbols"
    | "avoidAmbiguous";
type CharKey = "lowercase" | "uppercase" | "numbers" | "symbols";

const FLAGS: { key: FlagKey; label: string }[] = [
    { key: "lowercase", label: "Lowercase" },
    { key: "uppercase", label: "Uppercase" },
    { key: "numbers", label: "Numbers" },
    { key: "symbols", label: "Symbols" },
    { key: "avoidAmbiguous", label: "Avoid ambiguous characters" },
];

const CHAR_KEYS: CharKey[] = ["lowercase", "uppercase", "numbers", "symbols"];

const SCORE_VARIANT = ["error", "error", "warning", "info", "success"] as const;

export type GeneratorView = "generator" | "history";

interface GeneratorPanelProps {
    view: GeneratorView;
    onViewChange: (view: GeneratorView) => void;
}

export function GeneratorPanel(props: GeneratorPanelProps) {
    const [options, setOptions] = createSignal<GeneratorOptions>({
        ...DEFAULT_GENERATOR_OPTIONS,
    });
    const [password, setPassword] = createSignal(
        generatePassword(DEFAULT_GENERATOR_OPTIONS)
    );
    const [history, setHistory] = createSignal<GeneratorHistoryEntry[]>([]);
    let disposed = false;

    onCleanup(() => {
        disposed = true;
    });

    void (async () => {
        const [saved, entries] = await Promise.all([
            loadGeneratorOptions(),
            loadGeneratorHistory(),
        ]);
        if (disposed) return;
        setOptions(saved);
        if (
            JSON.stringify(saved) !== JSON.stringify(DEFAULT_GENERATOR_OPTIONS)
        ) {
            setPassword(generatePassword(saved));
        }
        setHistory(entries);
    })();

    const strength = createMemo(() => estimateStrength(password()));

    function update(patch: Partial<GeneratorOptions>) {
        const next = normalizeGeneratorOptions({ ...options(), ...patch });
        setOptions(next);
        setPassword(generatePassword(next));
        void saveGeneratorOptions(next);
    }

    function toggleFlag(key: FlagKey) {
        const previous = options();
        const next = { ...previous, [key]: !previous[key] };
        if (CHAR_KEYS.includes(key as CharKey)) {
            if (!CHAR_KEYS.some((charKey) => next[charKey])) return;
        }
        update(next);
    }

    function remember(value: string) {
        if (!value) return;
        void recordGeneratorPassword(value).then((entries) => {
            if (entries.length > 0 && !disposed) setHistory(entries);
        });
    }

    function regenerate() {
        const next = generatePassword(options());
        setPassword(next);
        remember(next);
    }

    return (
        <Show
            when={props.view === "history"}
            fallback={
                <div class={PAGE_WRAPPER}>
                    <Card class="min-h-8 flex-row items-center gap-2 px-2">
                        <div
                            class="min-w-0 flex-1 font-mono text-sm leading-6 break-all text-foreground select-all"
                            data-slot="generated-password"
                        >
                            {password()}
                        </div>
                        <Badge variant={SCORE_VARIANT[strength().score]}>
                            {strength().label}
                        </Badge>
                    </Card>

                    <div class="flex gap-2">
                        <CopyButton
                            value={password()}
                            label="Copy password"
                            variant="outline"
                            size="sm"
                            showText
                            class="flex-1"
                            onCopy={() => remember(password())}
                        />
                        <Button
                            variant="outline"
                            size="sm"
                            class="flex-1"
                            onClick={regenerate}
                        >
                            <Icon icon={RefreshCw} class="size-3.5" />
                            New
                        </Button>
                    </div>

                    <div class="flex flex-col">
                        <div class="flex flex-col gap-0.5 pb-1">
                            <div class="flex items-center justify-between">
                                <span class="text-sm font-medium">Length</span>
                                <span class="font-mono text-xs text-muted-foreground tabular-nums">
                                    {options().length}
                                </span>
                            </div>
                            <NumberSlider
                                value={options().length}
                                min={GENERATOR_LIMITS.min}
                                max={64}
                                step={1}
                                label="Password length"
                                onValueChange={(length) => update({ length })}
                            />
                        </div>
                        <div class="flex flex-col gap-1.5">
                            <For each={FLAGS}>
                                {(flag) => (
                                    <>
                                        <LabeledSwitch
                                            label={flag.label}
                                            checked={options()[flag.key]}
                                            onCheckedChange={() =>
                                                toggleFlag(flag.key)
                                            }
                                        />
                                    </>
                                )}
                            </For>
                        </div>
                    </div>

                    <Button
                        variant="outline"
                        size="sm"
                        class="w-full justify-between"
                        onClick={() => props.onViewChange("history")}
                    >
                        <span class="flex items-center gap-1.5">
                            <Icon icon={History} class="size-3.5" />
                            History
                        </span>
                        <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Show when={history().length > 0}>
                                {history().length}
                            </Show>
                            <Icon icon={ChevronRight} class="size-3.5" />
                        </span>
                    </Button>
                </div>
            }
        >
            <div class={PAGE_WRAPPER}>
                <Show
                    when={history().length > 0}
                    fallback={
                        <p class="py-8 text-center text-sm text-muted-foreground">
                            No generated passwords yet
                        </p>
                    }
                >
                    <Card class="max-h-96 overflow-hidden">
                        <ScrollArea
                            class="flex max-h-[calc(24rem-2px)] flex-col"
                            scrollFade
                        >
                            <div class="flex flex-col divide-y px-2">
                                <For each={history()}>
                                    {(entry) => (
                                        <div
                                            class="flex items-start gap-2 py-2"
                                            data-slot="generator-history-entry"
                                        >
                                            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                                                <span
                                                    class="font-mono text-xs break-all"
                                                    data-slot="generator-history-value"
                                                >
                                                    {entry.value}
                                                </span>
                                                <span class="text-xs text-muted-foreground">
                                                    {formatRelative(
                                                        entry.createdAt
                                                    )}
                                                </span>
                                            </div>
                                            <CopyButton
                                                value={entry.value}
                                                label="Copy generated password"
                                                size="icon-xs"
                                                class="shrink-0"
                                            />
                                        </div>
                                    )}
                                </For>
                            </div>
                        </ScrollArea>
                    </Card>
                </Show>
            </div>
        </Show>
    );
}
