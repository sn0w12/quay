import { browser } from "wxt/browser";

import { cardSummary } from "@/lib/cards";
import { faviconUrlForUri } from "@/lib/matching";
import { CipherType, type VaultItem, type VaultSnapshot } from "@/lib/types";

export const PAGE_WRAPPER = "flex flex-col gap-2 px-3 pb-3 pt-2";
export const PROMPT_PAGE_WRAPPER = "flex w-full flex-col gap-2 p-3";

export interface VaultData extends VaultSnapshot {
    syncError?: string | null;
}

export function errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return String(error);
}

export function hostLabel(url: string): string {
    try {
        return new URL(url).host;
    } catch {
        return url;
    }
}

export function formatRelative(timestamp: number | null): string {
    if (!timestamp) return "Never";
    const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
    if (seconds < 10) return "Just now";
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    return new Date(timestamp).toLocaleDateString();
}

export function sortItems(items: VaultItem[]): VaultItem[] {
    return [...items].sort((a, b) => {
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
}

export function itemSubtitle(item: VaultItem): string {
    if (item.type === CipherType.Login) return item.login?.username ?? "";
    if (item.type === CipherType.Card) {
        return item.card ? cardSummary(item.card) : "";
    }
    if (item.type === CipherType.Identity) {
        const identity = item.identity;
        if (!identity) return "";
        const fullName = [identity.firstName, identity.lastName]
            .filter(Boolean)
            .join(" ");
        return fullName || identity.email;
    }
    return "";
}

export function identityFullName(item: VaultItem): string {
    if (!item.identity) return "";
    return [
        item.identity.firstName,
        item.identity.middleName,
        item.identity.lastName,
    ]
        .filter(Boolean)
        .join(" ");
}

export function identityAddress(item: VaultItem): string {
    const identity = item.identity;
    if (!identity) return "";
    const locality = [identity.city, identity.state, identity.postalCode]
        .filter(Boolean)
        .join(", ");
    return [
        identity.address1,
        identity.address2,
        identity.address3,
        locality,
        identity.country,
    ]
        .filter(Boolean)
        .join("\n");
}

export function websiteHref(uri: string): string {
    const value = uri.trim();
    if (/^https?:\/\//i.test(value)) return value;
    return `https://${value}`;
}

export function websiteLabel(uri: string): string {
    try {
        const url = new URL(websiteHref(uri));
        const path = url.pathname === "/" ? "" : url.pathname;
        return `${url.host}${path}`;
    } catch {
        return uri;
    }
}

export function itemMatches(item: VaultItem, query: string): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    const haystack: string[] = [item.name, item.notes];
    if (item.login) {
        haystack.push(item.login.username, ...item.login.uris);
    }
    if (item.card) {
        haystack.push(
            item.card.cardholderName,
            item.card.brand,
            item.card.number,
            item.card.expMonth,
            item.card.expYear,
            item.card.code
        );
    }
    if (item.identity) {
        haystack.push(
            item.identity.firstName,
            item.identity.middleName,
            item.identity.lastName,
            item.identity.email,
            item.identity.username,
            item.identity.phone,
            item.identity.company
        );
    }
    for (const passkey of item.passkeys ?? []) {
        haystack.push(passkey.rpId, passkey.rpName, passkey.userName);
    }
    return haystack.some((value) => value.toLowerCase().includes(needle));
}

export function itemInitial(item: VaultItem): string {
    const source = item.name.trim() || itemSubtitle(item).trim() || "?";
    return source.charAt(0).toUpperCase();
}

export function itemFaviconUrl(item: VaultItem): string | null {
    if (item.type !== CipherType.Login) return null;
    for (const uri of item.login?.uris ?? []) {
        const url = faviconUrlForUri(uri);
        if (url) return url;
    }
    return null;
}

export function itemSiteUrl(item: VaultItem): string | null {
    if (item.type !== CipherType.Login) return null;
    for (const uri of item.login?.uris ?? []) {
        if (faviconUrlForUri(uri)) return websiteHref(uri);
    }
    return null;
}

export function openInTab(url: string): void {
    void browser.tabs.create({ url });
}
