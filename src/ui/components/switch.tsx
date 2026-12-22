import { Switch as PrimitiveSwitch, SwitchThumb } from "@ui-sdk/solid/switch";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

type Props = Omit<ComponentProps<typeof PrimitiveSwitch>, "children"> & {
    class?: string;
};

export function Switch(props: Props) {
    return (
        <PrimitiveSwitch
            {...omit(props, "class")}
            class={cn(
                "inline-flex h-[calc(var(--thumb-size)+2px)] w-[calc(var(--thumb-size)*2-2px)] shrink-0 items-center rounded-full p-px transition-[background-color,box-shadow] duration-200 outline-none [--thumb-size:--spacing(4)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-64 data-unchecked:bg-input",
                props.class
            )}
        >
            <SwitchThumb class="pointer-events-none block aspect-square h-full origin-left rounded-(--thumb-size) bg-background shadow-sm/5 will-change-transform [transition:translate_.15s,border-radius_.15s,scale_.1s_.1s,transform-origin_.15s] in-[[role=switch]:active,[data-slot=label]:active,[data-slot=field-label]:active]:not-data-disabled:scale-x-110 data-checked:origin-[var(--thumb-size)_50%] data-checked:translate-x-[calc(var(--thumb-size)-4px)] rtl:origin-right rtl:data-checked:origin-left rtl:data-checked:-translate-x-[calc(var(--thumb-size)-4px)]" />
        </PrimitiveSwitch>
    );
}
