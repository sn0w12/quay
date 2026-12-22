import {
    Tabs as PrimitiveTabs,
    TabsIndicator as PrimitiveIndicator,
    TabsList as PrimitiveList,
    TabsPanel as PrimitivePanel,
    TabsTab as PrimitiveTab,
} from "@ui-sdk/solid/tabs";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

export const Tabs = PrimitiveTabs;

export function TabsList(props: ComponentProps<typeof PrimitiveList>) {
    return (
        <PrimitiveList
            {...omit(props, "class")}
            class={cn(
                "relative z-0 flex w-fit items-center justify-center gap-x-0.5 rounded-lg bg-muted p-0.5 text-muted-foreground/72",
                props.class
            )}
        />
    );
}

export function TabsTab(props: ComponentProps<typeof PrimitiveTab>) {
    return (
        <PrimitiveTab
            {...omit(props, "class")}
            class={cn(
                "relative flex h-7.5 shrink-0 grow cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-[calc(--spacing(2.5)-1px)] text-sm font-medium whitespace-nowrap transition-[color,background-color,box-shadow] outline-none hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring data-disabled:pointer-events-none data-disabled:opacity-64 data-selected:text-foreground [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4",
                props.class
            )}
        />
    );
}

export function TabsPanel(props: ComponentProps<typeof PrimitivePanel>) {
    return (
        <PrimitivePanel
            {...omit(props, "class")}
            class={cn("flex-1 outline-none", props.class)}
        />
    );
}

export function TabsIndicator(
    props: ComponentProps<typeof PrimitiveIndicator>
) {
    return (
        <PrimitiveIndicator
            {...omit(props, "class")}
            class={cn(
                "absolute z-0 rounded-md bg-background shadow-sm/5 transition-[top,left,width,height] duration-200 ease-in-out motion-reduce:transition-none dark:bg-input",
                props.class
            )}
        />
    );
}
