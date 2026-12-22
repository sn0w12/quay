import {
    Slider as PrimitiveSlider,
    SliderControl,
    SliderIndicator,
    SliderThumb,
    SliderTrack,
} from "@ui-sdk/solid/slider";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

type Props = Omit<
    ComponentProps<typeof PrimitiveSlider>,
    "children" | "value" | "defaultValue" | "onValueChange" | "controller"
> & {
    value: number;
    onValueChange: (value: number) => void;
    label: string;
    class?: string;
};

export function NumberSlider(props: Props) {
    return (
        <PrimitiveSlider
            {...omit(props, "value", "onValueChange", "label", "class")}
            value={props.value}
            onValueChange={(next) => {
                if (typeof next === "number") props.onValueChange(next);
                else if (Array.isArray(next) && typeof next[0] === "number") {
                    props.onValueChange(next[0]);
                }
            }}
            class={cn("data-[orientation=horizontal]:w-full", props.class)}
        >
            <SliderControl class="flex touch-none select-none data-disabled:pointer-events-none data-disabled:opacity-64 data-[orientation=horizontal]:w-full data-[orientation=horizontal]:min-w-44">
                <SliderTrack class="relative grow select-none before:absolute before:rounded-full before:bg-input data-[orientation=horizontal]:h-1 data-[orientation=horizontal]:w-full data-[orientation=horizontal]:before:inset-x-0.5 data-[orientation=horizontal]:before:inset-y-0">
                    <SliderIndicator class="rounded-full bg-primary select-none data-[orientation=horizontal]:ms-0.5" />
                    <SliderThumb
                        aria-label={props.label}
                        class="block size-4 shrink-0 rounded-full border border-input bg-white shadow-xs/5 transition-[box-shadow,scale] outline-none select-none not-dark:bg-clip-padding before:absolute before:inset-0 before:rounded-full before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:ring-[3px] has-focus-visible:ring-ring/24 data-dragging:scale-120 dark:border-background dark:has-focus-visible:ring-ring/48 [:has(*:focus-visible),[data-dragging]]:shadow-none"
                    />
                </SliderTrack>
            </SliderControl>
        </PrimitiveSlider>
    );
}
