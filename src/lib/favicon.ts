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

export async function resolveFaviconUrl(
    siteUrl: string
): Promise<string | null> {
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
}
