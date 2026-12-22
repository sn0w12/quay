import { RefreshCw } from "lucide";
import { For, createMemo, createSignal } from "solid-js";

import {
    DEFAULT_GENERATOR_OPTIONS,
    GENERATOR_LIMITS,
    estimateStrength,
    generatePassword,
    normalizeGeneratorOptions,
    type GeneratorOptions,
} from "@/lib/generator";
import { Badge } from "@/ui/components/badge";
import { Button } from "@/ui/components/button";
import { Card } from "@/ui/components/card";
import { Icon } from "@/ui/components/icon";
import { NumberSlider } from "@/ui/components/slider";
import { CopyButton } from "@/ui/copy-button";
import { LabeledSwitch } from "@/ui/labeled-switch";
import { PAGE_WRAPPER } from "./shared";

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

export function GeneratorPanel() {
    const [options, setOptions] = createSignal<GeneratorOptions>({
        ...DEFAULT_GENERATOR_OPTIONS,
    });
    const [seed, setSeed] = createSignal(0);

    const password = createMemo(() => {
        seed();
        return generatePassword(options());
    });
    const strength = createMemo(() => estimateStrength(password()));

    function update(patch: Partial<GeneratorOptions>) {
        setOptions((previous) =>
            normalizeGeneratorOptions({ ...previous, ...patch })
        );
    }

    function toggleFlag(key: FlagKey) {
        const previous = options();
        const next = { ...previous, [key]: !previous[key] };
        if (CHAR_KEYS.includes(key as CharKey)) {
            if (!CHAR_KEYS.some((charKey) => next[charKey])) return;
        }
        update(next);
    }

    return (
        <div class={PAGE_WRAPPER}>
            <Card class="min-h-8 flex-row items-center gap-2 rounded-lg px-2 before:rounded-[calc(var(--radius-lg)-1px)]">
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
                />
                <Button
                    variant="outline"
                    size="sm"
                    class="flex-1"
                    onClick={() => setSeed((value) => value + 1)}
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
                                    onCheckedChange={() => toggleFlag(flag.key)}
                                />
                            </>
                        )}
                    </For>
                </div>
            </div>
        </div>
    );
}
