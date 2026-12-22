import { Show, createSignal } from "solid-js";

import {
    cachedFaviconUrl,
    defaultFaviconUrl,
    resolveFaviconDataUrl,
    resolveFaviconUrl,
} from "@/lib/favicon";

interface FaviconProps {
    url?: string | null;
    siteUrl?: string | null;
    name: string;
    inline?: boolean;
    class?: string;
}

const loadedFavicons = new Set<string>();

export function Favicon(props: FaviconProps) {
    const siteUrl = props.siteUrl ?? null;
    const inline = Boolean(props.inline);
    const fallback = !inline && siteUrl ? defaultFaviconUrl(siteUrl) : null;
    const cached =
        !inline && siteUrl ? cachedFaviconUrl(siteUrl) : undefined;
    const initialSrc = inline
        ? null
        : ((cached || null) ?? props.url ?? fallback);
    const [src, setSrc] = createSignal<string | null>(initialSrc);
    const [loaded, setLoaded] = createSignal(
        Boolean(initialSrc && loadedFavicons.has(initialSrc))
    );
    const [failed, setFailed] = createSignal(false);
    const initial = () => (props.name.trim().charAt(0) || "?").toUpperCase();

    if (inline && siteUrl) {
        void resolveFaviconDataUrl(siteUrl).then((resolved) => {
            if (!resolved) return;
            setLoaded(loadedFavicons.has(resolved));
            setFailed(false);
            setSrc(resolved);
        });
    } else if (siteUrl && cached === undefined) {
        void resolveFaviconUrl(siteUrl).then((resolved) => {
            if (!resolved || resolved === src()) return;
            setLoaded(loadedFavicons.has(resolved));
            setFailed(false);
            setSrc(resolved);
        });
    }

    function handleLoad() {
        const value = src();
        if (value) loadedFavicons.add(value);
        setLoaded(true);
    }

    function handleError() {
        setLoaded(false);
        if (fallback && src() !== fallback) {
            setFailed(false);
            setSrc(fallback);
            setLoaded(Boolean(loadedFavicons.has(fallback)));
            return;
        }
        setFailed(true);
    }

    return (
        <span
            class={`relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg ${props.class ?? ""}`}
        >
            <span
                class={`absolute inset-0 flex items-center justify-center rounded-lg border bg-card text-xs font-semibold uppercase transition-opacity duration-150 ${
                    loaded() && !failed() ? "opacity-0" : ""
                }`}
            >
                {initial()}
            </span>
            <Show when={src() && !failed()}>
                <img
                    src={src() ?? ""}
                    alt=""
                    class={`absolute inset-0 size-full object-cover transition-opacity duration-150 ${
                        loaded() ? "opacity-100" : "opacity-0"
                    }`}
                    loading="lazy"
                    decoding="async"
                    referrerpolicy="no-referrer"
                    draggable={false}
                    ref={(el) => {
                        if (el.complete && el.naturalWidth > 0) {
                            handleLoad();
                        }
                    }}
                    onLoad={handleLoad}
                    onError={handleError}
                />
            </Show>
        </span>
    );
}
