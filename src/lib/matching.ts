import { getDomain } from "tldts";

export function normalizeHost(host: string): string {
    return host
        .trim()
        .toLowerCase()
        .replace(/\.(?=$|:)/, "");
}

function hostnameOf(host: string): string {
    if (host.startsWith("[")) {
        const end = host.indexOf("]");
        return end === -1 ? host : host.slice(0, end + 1);
    }
    const colon = host.indexOf(":");
    return colon === -1 ? host : host.slice(0, colon);
}

function portOf(host: string): string {
    const normalized = normalizeHost(host);
    if (normalized.startsWith("[")) {
        const end = normalized.indexOf("]");
        return end === -1 ? "" : normalized.slice(end + 1);
    }
    const colon = normalized.indexOf(":");
    return colon === -1 ? "" : normalized.slice(colon);
}

export function registrableDomain(host: string): string {
    const hostname = hostnameOf(normalizeHost(host));
    if (!hostname) return "";
    if (hostname.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
        return hostname;
    }
    if (hostname === "localhost") return hostname;
    return getDomain(hostname, { allowPrivateDomains: true }) ?? "";
}

export function parseUriHost(uri: string): string | null {
    const value = uri.trim();
    if (!value) return null;
    try {
        const parsed = new URL(
            /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`
        );
        if (
            parsed.protocol === "http:" ||
            parsed.protocol === "https:" ||
            parsed.protocol === "ws:" ||
            parsed.protocol === "wss:"
        ) {
            return normalizeHost(parsed.host);
        }
        return null;
    } catch {
        return null;
    }
}

export function hostOfUrl(url: string): string | null {
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null;
        }
        return normalizeHost(parsed.host);
    } catch {
        return null;
    }
}

function stripWww(host: string): string {
    return host.startsWith("www.") ? host.slice(4) : host;
}

export function matchScore(itemUri: string, pageHost: string): number {
    const itemHost = parseUriHost(itemUri);
    if (!itemHost) return 0;
    const page = normalizeHost(pageHost);
    if (!page) return 0;
    if (itemHost === page) return 3;
    if (stripWww(itemHost) === stripWww(page)) return 2;
    if (
        page.endsWith(`.${itemHost}`) &&
        registrableDomain(itemHost).length > 0
    ) {
        return 2;
    }
    const itemDomain = registrableDomain(itemHost);
    const pageDomain = registrableDomain(page);
    if (
        itemDomain &&
        itemDomain === pageDomain &&
        portOf(itemHost) === portOf(page)
    ) {
        return 1;
    }
    return 0;
}

export function matchScoreForUrl(itemUri: string, pageUrl: string): number {
    let page: URL;
    try {
        page = new URL(pageUrl);
    } catch {
        return 0;
    }
    if (page.protocol !== "http:" && page.protocol !== "https:") return 0;
    const value = itemUri.trim();
    if (!value) return 0;
    let item: URL;
    try {
        item = new URL(
            /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`
        );
    } catch {
        return 0;
    }
    if (page.protocol === "http:") {
        if (
            item.protocol === "https:" ||
            item.protocol === "wss:" ||
            item.protocol === "ws:"
        ) {
            return 0;
        }
    }
    return matchScore(itemUri, page.host);
}

export function bestUriScore(uris: string[], pageHost: string): number {
    let best = 0;
    for (const uri of uris) {
        const score = matchScore(uri, pageHost);
        if (score > best) best = score;
    }
    return best;
}

export function bestUriScoreForUrl(uris: string[], pageUrl: string): number {
    let best = 0;
    for (const uri of uris) {
        const score = matchScoreForUrl(uri, pageUrl);
        if (score > best) best = score;
    }
    return best;
}

export function faviconUrlForUri(uri: string): string | null {
    const value = uri.trim();
    if (!value) return null;
    try {
        const parsed = new URL(
            /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`
        );
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null;
        }
        return `${parsed.origin}/favicon.ico`;
    } catch {
        return null;
    }
}
