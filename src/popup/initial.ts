import { browser } from "wxt/browser";

import type { VaultStatus } from "@/lib/messages";
import type { Folder, VaultItem } from "@/lib/types";
import type { VaultData } from "@/popup/shared";

interface AuthRecord {
    email?: string;
    serverUrl?: string;
}

interface SettingsRecord {
    lockTimeoutMinutes?: number;
    lastEmail?: string | null;
    lastServerUrl?: string | null;
}

interface SessionRecord {
    items?: VaultItem[];
    folders?: Folder[];
    email?: string;
    serverUrl?: string;
    syncedAt?: number;
    lastActive?: number;
}

export interface InitialPopupState {
    status: VaultStatus;
    vault: VaultData | null;
}

export async function readInitialState(): Promise<InitialPopupState | null> {
    try {
        const [local, sessionStore] = await Promise.all([
            browser.storage.local.get(["vw.auth", "vw.settings"]),
            browser.storage.session.get("vw.session"),
        ]);
        const auth = (local["vw.auth"] as AuthRecord | undefined) ?? null;
        const settings =
            (local["vw.settings"] as SettingsRecord | undefined) ?? {};
        const stored =
            (sessionStore["vw.session"] as SessionRecord | undefined) ?? null;
        const lockTimeoutMinutes =
            typeof settings.lockTimeoutMinutes === "number"
                ? settings.lockTimeoutMinutes
                : 15;
        const sessionValid = Boolean(
            stored &&
            stored.items &&
            (lockTimeoutMinutes === 0 ||
                Date.now() - (stored.lastActive ?? 0) <=
                    lockTimeoutMinutes * 60_000)
        );
        const status: VaultStatus = {
            state: sessionValid ? "unlocked" : auth ? "locked" : "setup",
            email: auth?.email ?? settings.lastEmail ?? null,
            serverUrl: auth?.serverUrl ?? settings.lastServerUrl ?? "",
            syncedAt: sessionValid ? (stored?.syncedAt ?? null) : null,
            lockTimeoutMinutes,
            hasCachedVault: false,
        };
        const vault: VaultData | null =
            sessionValid && stored
                ? {
                      items: stored.items ?? [],
                      folders: stored.folders ?? [],
                      email: stored.email ?? auth?.email ?? "",
                      serverUrl: stored.serverUrl ?? auth?.serverUrl ?? "",
                      syncedAt: stored.syncedAt ?? 0,
                  }
                : null;
        return { status, vault };
    } catch {
        return null;
    }
}
