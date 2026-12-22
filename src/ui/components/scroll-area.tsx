import {
    ScrollArea as PrimitiveScrollArea,
    ScrollAreaContent,
    ScrollAreaCorner,
    ScrollAreaScrollbar,
    ScrollAreaThumb,
    ScrollAreaViewport,
} from "@ui-sdk/solid/scroll-area";
import { type ComponentProps, omit } from "solid-js";

import { cn } from "@/lib/cn";

interface ScrollAreaProps extends ComponentProps<typeof PrimitiveScrollArea> {
    scrollFade?: boolean;
    scrollbarGutter?: boolean;
    fill?: boolean;
    clampContentMinWidth?: boolean;
    overscrollContain?: boolean;
}

export function ScrollArea(props: ScrollAreaProps) {
    const rootProps = omit(
        props,
        "class",
        "children",
        "scrollFade",
        "scrollbarGutter",
        "fill",
        "clampContentMinWidth",
        "overscrollContain"
    );
    return (
        <PrimitiveScrollArea
            {...rootProps}
            class={cn("size-full min-h-0", props.class)}
        >
            <ScrollAreaViewport
                class={cn(
                    "h-full min-h-0 flex-auto rounded-[inherit] transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                    props.overscrollContain &&
                        "data-overflow-x:overscroll-x-contain data-overflow-y:overscroll-y-contain",
                    props.scrollFade && "scroll-area-fade",
                    props.scrollbarGutter &&
                        "data-overflow-x:pb-2.5 data-overflow-y:pe-2.5"
                )}
                data-slot="scroll-area-viewport"
            >
                <ScrollAreaContent
                    class={cn(
                        props.fill && "size-full",
                        props.clampContentMinWidth !== false && "min-w-0!"
                    )}
                    data-slot="scroll-area-content"
                    style={
                        props.clampContentMinWidth === false
                            ? undefined
                            : { "min-width": 0 }
                    }
                >
                    {props.children}
                </ScrollAreaContent>
            </ScrollAreaViewport>
            <ScrollBar orientation="vertical" />
            <ScrollBar orientation="horizontal" />
            <ScrollAreaCorner data-slot="scroll-area-corner" />
        </PrimitiveScrollArea>
    );
}

type ScrollBarProps = ComponentProps<typeof ScrollAreaScrollbar>;

export function ScrollBar(props: ScrollBarProps) {
    const scrollbarProps = omit(props, "class", "orientation");
    return (
        <ScrollAreaScrollbar
            {...scrollbarProps}
            class={cn(
                "m-1 flex opacity-0 transition-opacity delay-300 data-hovering:opacity-100 data-hovering:delay-0 data-hovering:duration-100 data-scrolling:opacity-100 data-scrolling:delay-0 data-scrolling:duration-100 data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:flex-col data-[orientation=vertical]:w-1.5",
                props.class
            )}
            data-slot="scroll-area-scrollbar"
            orientation={props.orientation ?? "vertical"}
        >
            <ScrollAreaThumb
                class="relative flex-1 rounded-full bg-foreground/20"
                data-slot="scroll-area-thumb"
            />
        </ScrollAreaScrollbar>
    );
}

export { PrimitiveScrollArea as ScrollAreaPrimitive };
