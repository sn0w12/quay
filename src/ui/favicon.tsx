import { Show, createSignal } from "solid-js";

import { defaultFaviconUrl, resolveFaviconUrl } from "@/lib/favicon";

interface FaviconProps {
    url?: string | null;
    siteUrl?: string | null;
    name: string;
    class?: string;
}

export function Favicon(props: FaviconProps) {
    const siteUrl = props.siteUrl ?? null;
    const fallback = siteUrl ? defaultFaviconUrl(siteUrl) : null;
    const [src, setSrc] = createSignal<string | null>(props.url ?? fallback);
    const [loaded, setLoaded] = createSignal(false);
    const [failed, setFailed] = createSignal(false);
    const initial = () => (props.name.trim().charAt(0) || "?").toUpperCase();

    if (siteUrl) {
        void resolveFaviconUrl(siteUrl).then((resolved) => {
            if (!resolved || resolved === src()) return;
            setLoaded(false);
            setFailed(false);
            setSrc(resolved);
        });
    }

    function handleError() {
        setLoaded(false);
        if (fallback && src() !== fallback) {
            setFailed(false);
            setSrc(fallback);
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
                    onLoad={() => setLoaded(true)}
                    onError={handleError}
                />
            </Show>
        </span>
    );
}
