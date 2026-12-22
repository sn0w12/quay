import {
    Meter as PrimitiveMeter,
    MeterIndicator,
    MeterTrack,
} from "@ui-sdk/solid/meter";
import { omit } from "solid-js";

import { cn } from "@/lib/cn";

interface Props {
    value: number;
    min?: number;
    max?: number;
    class?: string;
    indicatorClass?: string;
}

export function Meter(props: Props) {
    return (
        <PrimitiveMeter
            {...omit(props, "value", "min", "max", "class", "indicatorClass")}
            value={props.value}
            class={cn("flex w-full flex-col gap-2", props.class)}
        >
            <MeterTrack class="block h-2 w-full overflow-hidden bg-input">
                <MeterIndicator
                    class={cn(
                        "bg-primary transition-all duration-500",
                        props.indicatorClass
                    )}
                />
            </MeterTrack>
        </PrimitiveMeter>
    );
}
