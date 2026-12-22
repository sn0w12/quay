import { Search } from "lucide";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

import { Icon } from "./components/icon";
import { Input } from "./components/input";

export function SearchInput(props: ComponentProps<typeof Input>) {
    return (
        <div
            class={cn(
                "relative w-full [&_[data-slot=input]]:ps-8",
                props.class
            )}
            data-slot="search-input"
        >
            <Icon
                icon={Search}
                class="pointer-events-none absolute start-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input {...omit(props, "class")} type="search" />
        </div>
    );
}
