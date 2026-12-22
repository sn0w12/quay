import { browser } from "wxt/browser";

import type { VaultStatus } from "@/lib/messages";
import { stripPasskeyPrivateKeys } from "@/lib/sanitize";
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

interface StoredRecords {
    auth: AuthRecord | null;
    settings: SettingsRecord;
    stored: SessionRecord | null;
}

const DEFAULT_LOCK_TIMEOUT_MINUTES = 15;

async function readStoredRecords(): Promise<StoredRecords> {
    const [local, sessionStore] = await Promise.all([
        browser.storage.local.get(["vw.auth", "vw.settings"]),
        browser.storage.session.get("vw.session"),
    ]);
    return {
        auth: (local["vw.auth"] as AuthRecord | undefined) ?? null,
        settings: (local["vw.settings"] as SettingsRecord | undefined) ?? {},
        stored:
            (sessionStore["vw.session"] as SessionRecord | undefined) ?? null,
    };
}

function lockTimeoutFromSettings(settings: SettingsRecord): number {
    return typeof settings.lockTimeoutMinutes === "number"
        ? settings.lockTimeoutMinutes
        : DEFAULT_LOCK_TIMEOUT_MINUTES;
}

function isSessionValid(
    stored: SessionRecord | null,
    lockTimeoutMinutes: number
): stored is SessionRecord {
    if (!stored || !stored.items) return false;
    if (lockTimeoutMinutes === 0) return true;
    return (
        Date.now() - (stored.lastActive ?? 0) <= lockTimeoutMinutes * 60_000
    );
}

function buildStatus(
    auth: AuthRecord | null,
    settings: SettingsRecord,
    stored: SessionRecord | null,
    sessionValid: boolean,
    lockTimeoutMinutes: number
): VaultStatus {
    return {
        state: sessionValid ? "unlocked" : auth ? "locked" : "setup",
        email: auth?.email ?? settings.lastEmail ?? null,
        serverUrl: auth?.serverUrl ?? settings.lastServerUrl ?? "",
        syncedAt: sessionValid ? (stored?.syncedAt ?? null) : null,
        lockTimeoutMinutes,
        hasCachedVault: false,
    };
}

function buildVault(auth: AuthRecord | null, stored: SessionRecord): VaultData {
    return {
        items: stripPasskeyPrivateKeys(stored.items ?? []),
        folders: stored.folders ?? [],
        email: stored.email ?? auth?.email ?? "",
        serverUrl: stored.serverUrl ?? auth?.serverUrl ?? "",
        syncedAt: stored.syncedAt ?? 0,
    };
}

export async function readInitialState(): Promise<InitialPopupState | null> {
    try {
        const { auth, settings, stored } = await readStoredRecords();
        const lockTimeoutMinutes = lockTimeoutFromSettings(settings);
        const sessionValid = isSessionValid(stored, lockTimeoutMinutes);
        const status = buildStatus(
            auth,
            settings,
            stored,
            sessionValid,
            lockTimeoutMinutes
        );
        const vault = sessionValid ? buildVault(auth, stored) : null;
        return { status, vault };
    } catch {
        return null;
    }
}
