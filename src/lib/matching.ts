const TWO_LEVEL_SUFFIXES = new Set([
    "co.uk",
    "org.uk",
    "ac.uk",
    "gov.uk",
    "me.uk",
    "com.au",
    "net.au",
    "org.au",
    "edu.au",
    "gov.au",
    "co.nz",
    "net.nz",
    "org.nz",
    "co.jp",
    "ne.jp",
    "or.jp",
    "ac.jp",
    "go.jp",
    "com.br",
    "net.br",
    "org.br",
    "co.in",
    "net.in",
    "org.in",
    "com.mx",
    "com.ar",
    "com.tr",
    "com.cn",
    "com.sg",
    "com.hk",
    "com.tw",
    "com.my",
    "co.za",
    "co.kr",
    "co.il",
    "co.id",
    "co.th",
    "co.ve",
    "com.co",
    "com.pe",
    "com.ua",
    "github.io",
    "gitlab.io",
    "pages.dev",
    "vercel.app",
    "netlify.app",
    "herokuapp.com",
]);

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

export function registrableDomain(host: string): string {
    const hostname = hostnameOf(normalizeHost(host));
    if (!hostname) return "";
    if (hostname.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
        return hostname;
    }
    const labels = hostname.split(".");
    if (labels.length <= 2) return hostname;
    const lastTwo = labels.slice(-2).join(".");
    if (TWO_LEVEL_SUFFIXES.has(lastTwo) && labels.length >= 3) {
        return labels.slice(-3).join(".");
    }
    return lastTwo;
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
    if (page.endsWith(`.${itemHost}`)) return 2;
    const itemDomain = registrableDomain(itemHost);
    const pageDomain = registrableDomain(page);
    if (itemDomain && itemDomain === pageDomain) return 1;
    return 0;
}

export function bestUriScore(uris: string[], pageHost: string): number {
    let best = 0;
    for (const uri of uris) {
        const score = matchScore(uri, pageHost);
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
