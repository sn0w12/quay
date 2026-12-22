import {
    Select as PrimitiveSelect,
    SelectContent,
    SelectItem,
    SelectItemIndicator,
    SelectTrigger,
    SelectValue,
} from "@ui-sdk/solid/select";
import { Check, ChevronsUpDown } from "lucide";
import { For } from "solid-js";

import { cn } from "@/lib/cn";

import { Icon } from "./icon";
import { ScrollArea } from "./scroll-area";

export interface SelectOption {
    value: string;
    label: string;
}

type Props = {
    value: string;
    onValueChange: (value: string) => void;
    items: SelectOption[];
    placeholder?: string;
    label?: string;
    class?: string;
    disabled?: boolean;
    id?: string;
};

export function SelectField(props: Props) {
    return (
        <div class={cn("w-full", props.class)}>
            <PrimitiveSelect
                items={props.items}
                value={props.value}
                disabled={props.disabled}
                onValueChange={(next) => {
                    if (typeof next === "string") props.onValueChange(next);
                }}
            >
                <SelectTrigger
                    id={props.id}
                    aria-label={props.label}
                    class="relative inline-flex min-h-8 w-full min-w-36 cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-background px-[calc(--spacing(3)-1px)] text-left text-sm text-foreground shadow-xs/5 ring-ring/24 transition-shadow outline-none select-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-data-disabled:not-focus-visible:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-visible:border-ring focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-64 dark:bg-input/32 dark:not-data-disabled:not-focus-visible:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]"
                >
                    <SelectValue class="flex-1 truncate data-placeholder:text-muted-foreground/72" />
                    <Icon
                        icon={ChevronsUpDown}
                        class="pointer-events-none -me-1 size-4 shrink-0 opacity-80"
                    />
                </SelectTrigger>
                <SelectContent class="z-50 flex max-h-(--available-height) min-w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin) flex-col overflow-hidden rounded-lg border bg-popover p-1 text-foreground shadow-lg/5 outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]">
                    <ScrollArea
                        class="flex h-auto max-h-(--available-height) min-h-0 flex-1 flex-col rounded-none border-0"
                        scrollFade
                    >
                        <div class="flex flex-col">
                            <For each={props.items}>
                                {(item) => (
                                    <SelectItem
                                        value={item.value}
                                        class="grid min-h-7 cursor-default grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 rounded-sm py-1 ps-2 pe-4 text-sm outline-none select-none hover:bg-accent hover:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-64 data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                                    >
                                        <SelectItemIndicator class="col-start-1 inline-flex items-center">
                                            <Icon icon={Check} class="size-4" />
                                        </SelectItemIndicator>
                                        <span class="col-start-2 min-w-0 wrap-anywhere">
                                            {item.label}
                                        </span>
                                    </SelectItem>
                                )}
                            </For>
                        </div>
                    </ScrollArea>
                </SelectContent>
            </PrimitiveSelect>
        </div>
    );
}
