import { browser } from "wxt/browser";

const CACHE_KEY = "vw.favicons";
const HIT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const MAX_HTML_BYTES = 300_000;
const MAX_ICON_BYTES = 256_000;
const INLINE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface CacheEntry {
    url: string | null;
    at: number;
}

type FaviconCache = Record<string, CacheEntry>;

let cache: FaviconCache | null = null;
let loadingCache: Promise<FaviconCache> | null = null;
const inFlight = new Map<string, Promise<string | null>>();
const inlineCache = new Map<string, { dataUrl: string | null; at: number }>();
const inlineInFlight = new Map<string, Promise<string | null>>();
let legacyCacheCleaned = false;

function attributeValue(attrs: string, name: string): string | null {
    const pattern = new RegExp(
        `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` +
            "`" +
            `]+))`,
        "i"
    );
    const match = pattern.exec(attrs);
    if (!match) return null;
    return (match[1] ?? match[2] ?? match[3] ?? "").trim() || null;
}

export function extractIconHref(html: string, baseUrl: string): string | null {
    const links = html.match(/<link\b[^>]*>/gi) ?? [];
    let appleIcon: string | null = null;
    for (const tag of links) {
        const attrs = tag.slice(5, -1);
        const rel = (attributeValue(attrs, "rel") ?? "").toLowerCase();
        const href = attributeValue(attrs, "href");
        if (!rel || !href) continue;
        const relTokens = rel.split(/\s+/);
        if (relTokens.includes("icon")) {
            try {
                const resolved = new URL(href, baseUrl);
                if (
                    resolved.protocol === "http:" ||
                    resolved.protocol === "https:"
                ) {
                    return resolved.toString();
                }
            } catch {
                // Ignore malformed href values.
            }
        } else if (relTokens.includes("apple-touch-icon") && !appleIcon) {
            try {
                const resolved = new URL(href, baseUrl);
                if (
                    resolved.protocol === "http:" ||
                    resolved.protocol === "https:"
                ) {
                    appleIcon = resolved.toString();
                }
            } catch {
                // Ignore malformed href values.
            }
        }
    }
    return appleIcon;
}

async function loadCache(): Promise<FaviconCache> {
    if (!legacyCacheCleaned) {
        legacyCacheCleaned = true;
        void browser.storage.local.remove(CACHE_KEY).catch(() => {});
    }
    if (cache) return cache;
    if (!loadingCache) {
        loadingCache = browser.storage.session
            .get(CACHE_KEY)
            .then((stored) => {
                cache = (stored[CACHE_KEY] as FaviconCache | undefined) ?? {};
                return cache;
            })
            .catch(() => {
                cache = {};
                return cache;
            })
            .finally(() => {
                loadingCache = null;
            });
    }
    return loadingCache;
}

async function writeCache(origin: string, url: string | null): Promise<void> {
    const entries = await loadCache();
    entries[origin] = { url, at: Date.now() };
    browser.storage.session.set({ [CACHE_KEY]: entries }).catch(() => {});
}

async function readHtml(response: Response): Promise<string> {
    if (!response.body) return response.text();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    try {
        while (text.length < MAX_HTML_BYTES) {
            const { value, done } = await reader.read();
            if (done) break;
            text += decoder.decode(value, { stream: true });
        }
    } finally {
        reader.cancel().catch(() => {});
    }
    return text;
}

async function fetchDeclaredIcon(origin: string): Promise<string | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
        const response = await fetch(`${origin}/`, {
            credentials: "omit",
            redirect: "follow",
            signal: controller.signal,
            headers: { Accept: "text/html,application/xhtml+xml" },
        });
        if (!response.ok) return null;
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType && !/html/i.test(contentType)) return null;
        const html = await readHtml(response);
        return extractIconHref(html, response.url || `${origin}/`);
    } catch {
        return null;
    } finally {
        clearTimeout(timeout);
    }
}

export async function resolveFaviconUrl(
    siteUrl: string
): Promise<string | null> {
    let origin: string;
    try {
        const parsed = new URL(siteUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null;
        }
        origin = parsed.origin;
    } catch {
        return null;
    }

    const entries = await loadCache();
    const cached = entries[origin];
    if (cached) {
        const ttl = cached.url ? HIT_TTL_MS : MISS_TTL_MS;
        if (Date.now() - cached.at < ttl) return cached.url;
    }

    const pending = inFlight.get(origin);
    if (pending) return pending;

    const lookup = fetchDeclaredIcon(origin)
        .then(async (url) => {
            await writeCache(origin, url);
            return url;
        })
        .finally(() => {
            inFlight.delete(origin);
        });
    inFlight.set(origin, lookup);
    return lookup;
}

async function readIconBytes(response: Response): Promise<Uint8Array | null> {
    if (!response.body) {
        const buffer = new Uint8Array(await response.arrayBuffer());
        return buffer.byteLength > MAX_ICON_BYTES ? null : buffer;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value) continue;
            total += value.byteLength;
            if (total > MAX_ICON_BYTES) {
                await reader.cancel().catch(() => {});
                return null;
            }
            chunks.push(value);
        }
    } finally {
        reader.cancel().catch(() => {});
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return bytes;
}

async function fetchIconDataUrl(iconUrl: string): Promise<string | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
        const parsed = new URL(iconUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null;
        }
        const response = await fetch(parsed.toString(), {
            credentials: "omit",
            redirect: "follow",
            signal: controller.signal,
        });
        if (!response.ok) return null;
        const contentType = (
            response.headers.get("content-type") ?? ""
        )
            .split(";")[0]
            .trim()
            .toLowerCase();
        if (!contentType.startsWith("image/")) return null;
        const bytes = await readIconBytes(response);
        if (!bytes || bytes.byteLength === 0) return null;
        let binary = "";
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(
                ...bytes.subarray(i, i + chunkSize)
            );
        }
        return `data:${contentType};base64,${btoa(binary)}`;
    } catch {
        return null;
    } finally {
        clearTimeout(timeout);
    }
}

export async function resolveFaviconDataUrl(
    siteUrl: string
): Promise<string | null> {
    let origin: string;
    try {
        const parsed = new URL(siteUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null;
        }
        origin = parsed.origin;
    } catch {
        return null;
    }
    const cached = inlineCache.get(origin);
    if (cached && Date.now() - cached.at < INLINE_TTL_MS) {
        return cached.dataUrl;
    }
    const pending = inlineInFlight.get(origin);
    if (pending) return pending;
    const lookup = (async () => {
        let iconUrl: string | null = null;
        try {
            iconUrl = await resolveFaviconUrl(siteUrl);
        } catch {
            iconUrl = null;
        }
        let dataUrl = iconUrl ? await fetchIconDataUrl(iconUrl) : null;
        const fallbackUrl = `${origin}/favicon.ico`;
        if (!dataUrl && iconUrl !== fallbackUrl) {
            dataUrl = await fetchIconDataUrl(fallbackUrl);
        }
        inlineCache.set(origin, { dataUrl, at: Date.now() });
        return dataUrl;
    })().finally(() => {
        inlineInFlight.delete(origin);
    });
    inlineInFlight.set(origin, lookup);
    return lookup;
}
