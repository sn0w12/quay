import { browser } from "wxt/browser";

export function defaultFaviconUrl(siteUrl: string): string | null {
    try {
        const parsed = new URL(siteUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null;
        }
        return `${parsed.origin}/favicon.ico`;
    } catch {
        return null;
    }
}

const pending = new Map<string, Promise<string | null>>();
const resolved = new Map<string, string | null>();
const inlineResolved = new Map<string, string | null>();
const inlinePending = new Map<string, Promise<string | null>>();

function originOf(siteUrl: string): string | null {
    try {
        const parsed = new URL(siteUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null;
        }
        return parsed.origin;
    } catch {
        return null;
    }
}

export function cachedFaviconUrl(siteUrl: string): string | null | undefined {
    const origin = originOf(siteUrl);
    if (!origin) return null;
    return resolved.get(origin);
}

export function resolveFaviconUrl(siteUrl: string): Promise<string | null> {
    const origin = originOf(siteUrl);
    if (!origin) return Promise.resolve(null);
    if (resolved.has(origin)) {
        return Promise.resolve(resolved.get(origin) ?? null);
    }
    const cached = pending.get(origin);
    if (cached) return cached;
    const request = (async () => {
        let iconUrl: string | null = null;
        try {
            const response = (await browser.runtime.sendMessage({
                type: "favicon.resolve",
                siteUrl,
            })) as { ok?: boolean; data?: string | null } | undefined;
            if (response?.ok && typeof response.data === "string") {
                iconUrl = response.data;
            }
        } catch {
            iconUrl = null;
        }
        resolved.set(origin, iconUrl);
        return iconUrl;
    })();
    pending.set(origin, request);
    return request;
}

export function resolveFaviconDataUrl(
    siteUrl: string
): Promise<string | null> {
    const origin = originOf(siteUrl);
    if (!origin) return Promise.resolve(null);
    if (inlineResolved.has(origin)) {
        return Promise.resolve(inlineResolved.get(origin) ?? null);
    }
    const cached = inlinePending.get(origin);
    if (cached) return cached;
    const request = (async () => {
        let dataUrl: string | null = null;
        try {
            const response = (await browser.runtime.sendMessage({
                type: "favicon.inline",
                siteUrl,
            })) as { ok?: boolean; data?: string | null } | undefined;
            if (response?.ok && typeof response.data === "string") {
                dataUrl = response.data;
            }
        } catch {
            dataUrl = null;
        }
        inlineResolved.set(origin, dataUrl);
        return dataUrl;
    })();
    inlinePending.set(origin, request);
    return request;
}
