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

export function resolveFaviconUrl(siteUrl: string): Promise<string | null> {
    let origin: string;
    try {
        const parsed = new URL(siteUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return Promise.resolve(null);
        }
        origin = parsed.origin;
    } catch {
        return Promise.resolve(null);
    }
    const cached = pending.get(origin);
    if (cached) return cached;
    const request = (async () => {
        try {
            const response = (await browser.runtime.sendMessage({
                type: "favicon.resolve",
                siteUrl,
            })) as { ok?: boolean; data?: string | null } | undefined;
            return response?.ok && typeof response.data === "string"
                ? response.data
                : null;
        } catch {
            return null;
        }
    })();
    pending.set(origin, request);
    return request;
}
