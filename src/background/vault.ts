import { browser, type Browser } from "wxt/browser";

import {
    ApiError,
    TwoFactorRequiredError,
    createCipher,
    deleteCipher,
    fetchSync,
    login as apiLogin,
    normalizeServerUrl,
    prelogin,
    refreshToken,
    updateCipher,
} from "@/lib/api";
import { cardSummary } from "@/lib/cards";
import {
    decryptCiphers,
    decryptFolders,
    encryptItemInput,
    mergeItemInput,
} from "@/lib/ciphers";
import {
    b64ToBytes,
    bytesToB64,
    decryptBytes,
    deriveMasterKey,
    hashMasterPassword,
    stretchMasterKey,
    symmetricKeyFromBytes,
    type Bytes,
    type SymmetricKey,
} from "@/lib/crypto";
import {
    bestUriScore,
    bestUriScoreForUrl,
    hostOfUrl,
    matchScoreForUrl,
} from "@/lib/matching";
import type { VaultRequest, VaultResponse, VaultStatus } from "@/lib/messages";
import {
    CipherType,
    type CardMatch,
    type Folder,
    type IdentityMatch,
    type ItemInput,
    type LoginMatch,
    type RevealedSecret,
    type SyncResponse,
    type VaultItem,
    type VaultSnapshot,
} from "@/lib/types";
import {
    algorithmFromRecord,
    b64UrlToBytes,
    buildAttestationObject,
    buildAuthData,
    bytesEqual as webauthnBytesEqual,
    bytesToB64Url,
    clientDataJson,
    concatBytes,
    coseKeyEd25519,
    coseKeyEs256,
    coseKeyRs256,
    credentialIdBytes,
    decodeB64Data,
    isValidRpId,
    p1363ToDer,
    selectPasskeyAlgorithm,
    sha256,
    type PasskeyAlgorithm,
    type PasskeyAssertionResult,
    type PasskeyCreationResult,
    type PasskeyRecord,
    type SerializedPublicKeyCredentialCreationOptions,
    type SerializedPublicKeyCredentialRequestOptions,
} from "@/lib/webauthn";

import {
    decryptJson,
    encryptJson,
    isEncryptedEnvelope,
} from "@/lib/secureStore";

import { stripPasskeyPrivateKeys } from "@/lib/sanitize";

import { requestBasicAuthApproval } from "./basicAuthApproval";
import { clearGeneratorHistory } from "./generatorHistory";
import {
    requestPasskeyApproval,
    type PasskeyChoice,
    type PasskeyDecision,
    type PasskeyMatchChoice,
    type PendingPasskeyData,
} from "./passkeyApproval";

const AUTH_KEY = "vw.auth";
const CACHE_KEY = "vw.cache";
const SETTINGS_KEY = "vw.settings";
const SESSION_KEY = "vw.session";
const UNLOCKED_KEY = "vw.unlocked";
const LOCK_ALARM = "vw.lock";
const DEFAULT_LOCK_MINUTES = 15;
const TOKEN_SKEW_MS = 60_000;
const MAX_MATCHES = 5;

interface SettingsRecord {
    lockTimeoutMinutes: number;
    deviceId: string | null;
    lastEmail: string | null;
    lastServerUrl: string | null;
}

function mergeSettings(value: unknown): SettingsRecord {
    const base: SettingsRecord = {
        lockTimeoutMinutes: DEFAULT_LOCK_MINUTES,
        deviceId: null,
        lastEmail: null,
        lastServerUrl: null,
    };
    return typeof value === "object" && value !== null
        ? { ...base, ...(value as Partial<SettingsRecord>) }
        : base;
}

interface AuthRecord {
    serverUrl: string;
    email: string;
    deviceId: string;
    userId?: string | null;
    refreshToken: string;
    protectedUserKey: string;
    kdf: number;
    kdfIterations: number;
    kdfMemory: number | null;
    kdfParallelism: number | null;
    accessToken: string | null;
    accessTokenExpiresAt: number;
}

interface CacheRecord {
    syncedAt: number;
    raw: SyncResponse;
}

interface SessionRecord {
    userKey: string;
    items: VaultItem[];
    folders: Folder[];
    email: string;
    serverUrl: string;
    syncedAt: number;
    lastActive: number;
}

function isAuthRecord(value: unknown): value is AuthRecord {
    if (!value || typeof value !== "object") return false;
    const record = value as Record<string, unknown>;
    return (
        typeof record.serverUrl === "string" &&
        typeof record.email === "string" &&
        typeof record.protectedUserKey === "string"
    );
}

class VaultError extends Error {
    code: string;

    constructor(code: string, message: string) {
        super(message);
        this.name = "VaultError";
        this.code = code;
    }
}

let loaded = false;
let loading: Promise<void> | null = null;
let settings: SettingsRecord = {
    lockTimeoutMinutes: DEFAULT_LOCK_MINUTES,
    deviceId: null,
    lastEmail: null,
    lastServerUrl: null,
};
let auth: AuthRecord | null = null;
let cache: CacheRecord | null = null;
let session: SessionRecord | null = null;
let userKey: SymmetricKey | null = null;
let lastPersistedActive = 0;
let persistedUnlocked: string | null = null;

function errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return String(error);
}

async function load(): Promise<void> {
    if (loaded) return;
    if (loading) return loading;
    loading = (async () => {
        const [local, sess] = await Promise.all([
            browser.storage.local.get([
                AUTH_KEY,
                CACHE_KEY,
                SETTINGS_KEY,
                UNLOCKED_KEY,
            ]),
            browser.storage.session.get([SESSION_KEY, AUTH_KEY]),
        ]);
        settings = mergeSettings(local[SETTINGS_KEY]);
        const storedAuth = local[AUTH_KEY];
        let legacyAuth = false;
        if (isEncryptedEnvelope(storedAuth)) {
            const decryptedAuth = await decryptJson<AuthRecord>(storedAuth);
            auth = isAuthRecord(decryptedAuth) ? decryptedAuth : null;
        } else if (isAuthRecord(storedAuth)) {
            auth = storedAuth;
            legacyAuth = true;
        } else {
            auth = null;
        }
        if (!auth && isAuthRecord(sess[AUTH_KEY])) {
            auth = sess[AUTH_KEY] as AuthRecord;
        }
        if (legacyAuth) await saveAuth();
        cache = (local[CACHE_KEY] as CacheRecord | undefined) ?? null;
        const storedUnlocked = local[UNLOCKED_KEY];
        const legacyUnlocked =
            storedUnlocked &&
            typeof storedUnlocked === "object" &&
            "userKey" in storedUnlocked;
        if (legacyUnlocked) {
            void browser.storage.local.remove(UNLOCKED_KEY).catch(() => {});
        }
        const storedSession =
            (sess[SESSION_KEY] as SessionRecord | undefined) ?? null;
        if (storedSession) {
            try {
                userKey = symmetricKeyFromBytes(
                    b64ToBytes(storedSession.userKey)
                );
                session = storedSession;
                const timeout = settings.lockTimeoutMinutes;
                if (
                    timeout > 0 &&
                    Date.now() - storedSession.lastActive > timeout * 60_000
                ) {
                    await clearSession();
                }
            } catch {
                await clearSession();
            }
        }
        if (
            !session &&
            auth &&
            cache &&
            settings.lockTimeoutMinutes === 0 &&
            isEncryptedEnvelope(storedUnlocked)
        ) {
            const persistedKey = await decryptJson<string>(storedUnlocked);
            if (typeof persistedKey === "string") {
                try {
                    const key = symmetricKeyFromBytes(b64ToBytes(persistedKey));
                    const items = await decryptCiphers(
                        key,
                        cache.raw.ciphers,
                        cache.raw.profile
                    );
                    const folders = await decryptFolders(
                        key,
                        cache.raw.folders
                    );
                    userKey = key;
                    persistedUnlocked = persistedKey;
                    session = {
                        userKey: persistedKey,
                        items,
                        folders,
                        email: auth.email,
                        serverUrl: auth.serverUrl,
                        syncedAt: cache.syncedAt,
                        lastActive: Date.now(),
                    };
                    await saveSession();
                } catch {
                    await dropUnlocked();
                }
            } else {
                await dropUnlocked();
            }
        }
        if (settings.lockTimeoutMinutes !== 0 && storedUnlocked !== undefined) {
            void browser.storage.local.remove(UNLOCKED_KEY).catch(() => {});
        }
        loaded = true;
    })();
    try {
        await loading;
    } finally {
        loading = null;
    }
}

browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local") {
        if (changes[SETTINGS_KEY]) {
            settings = mergeSettings(changes[SETTINGS_KEY].newValue);
        }
    }
});

async function saveSettings(): Promise<void> {
    await browser.storage.local.set({ [SETTINGS_KEY]: settings });
}

async function saveAuth(): Promise<void> {
    if (!auth) {
        await browser.storage.local.remove(AUTH_KEY);
        await browser.storage.session.remove(AUTH_KEY).catch(() => {});
        return;
    }
    const encrypted = await encryptJson(auth);
    if (encrypted) {
        await browser.storage.local.set({ [AUTH_KEY]: encrypted });
        await browser.storage.session.remove(AUTH_KEY).catch(() => {});
        return;
    }
    await browser.storage.local.remove(AUTH_KEY);
    await browser.storage.session.set({ [AUTH_KEY]: auth });
}

async function saveCache(): Promise<void> {
    if (cache) await browser.storage.local.set({ [CACHE_KEY]: cache });
    else await browser.storage.local.remove(CACHE_KEY);
}

async function saveSession(): Promise<void> {
    if (session) {
        lastPersistedActive = session.lastActive;
        await browser.storage.session.set({ [SESSION_KEY]: session });
    } else {
        await browser.storage.session.remove(SESSION_KEY);
    }
}

async function clearSession(): Promise<void> {
    session = null;
    userKey = null;
    lastPersistedActive = 0;
    persistedUnlocked = null;
    await browser.storage.session.remove(SESSION_KEY);
    await browser.storage.local.remove(UNLOCKED_KEY);
    await browser.alarms.clear(LOCK_ALARM).catch(() => {});
}

async function persistUnlocked(): Promise<void> {
    if (!session || !auth || settings.lockTimeoutMinutes !== 0) return;
    if (persistedUnlocked === session.userKey) return;
    const encrypted = await encryptJson(session.userKey);
    if (!encrypted) return;
    persistedUnlocked = session.userKey;
    await browser.storage.local.set({ [UNLOCKED_KEY]: encrypted });
}

async function dropUnlocked(): Promise<void> {
    persistedUnlocked = null;
    await browser.storage.local.remove(UNLOCKED_KEY);
}

function timeoutMs(): number {
    return settings.lockTimeoutMinutes > 0
        ? settings.lockTimeoutMinutes * 60_000
        : 0;
}

async function scheduleLock(): Promise<void> {
    await browser.alarms.clear(LOCK_ALARM).catch(() => {});
    if (!session) return;
    const timeout = timeoutMs();
    if (timeout <= 0) return;
    await browser.alarms
        .create(LOCK_ALARM, { when: session.lastActive + timeout })
        .catch(() => {});
}

async function touch(): Promise<void> {
    if (!session) return;
    session.lastActive = Date.now();
    if (session.lastActive - lastPersistedActive > 15_000) {
        await saveSession();
    }
    await persistUnlocked();
    await scheduleLock();
}

export async function handleAlarm(alarm: Browser.alarms.Alarm): Promise<void> {
    if (alarm.name !== LOCK_ALARM) return;
    await load();
    if (!session) return;
    const timeout = timeoutMs();
    if (timeout <= 0) return;
    if (Date.now() - session.lastActive >= timeout) {
        await lockVault();
    } else {
        await scheduleLock();
    }
}

function requireSession(): {
    session: SessionRecord;
    auth: AuthRecord;
    userKey: SymmetricKey;
} {
    if (!session || !userKey || !auth) {
        throw new VaultError("locked", "Unlock your vault first");
    }
    return { session, auth, userKey };
}

function snapshot(
    syncError?: string | null
): VaultSnapshot & { syncError?: string | null } {
    if (!session) throw new VaultError("locked", "Unlock your vault first");
    return {
        items: stripPasskeyPrivateKeys(session.items),
        folders: session.folders,
        email: session.email,
        serverUrl: session.serverUrl,
        syncedAt: session.syncedAt,
        syncError: syncError ?? null,
    };
}

async function ensureAccessToken(force = false): Promise<string> {
    if (!auth) throw new VaultError("no-auth", "Sign in to your vault first");
    if (
        !force &&
        auth.accessToken &&
        Date.now() < auth.accessTokenExpiresAt - TOKEN_SKEW_MS
    ) {
        return auth.accessToken;
    }
    if (!auth.refreshToken)
        throw new VaultError(
            "session-expired",
            "Your session expired. Sign in again."
        );
    const token = await refreshToken(auth.serverUrl, auth.refreshToken);
    auth = {
        ...auth,
        accessToken: token.accessToken,
        accessTokenExpiresAt: Date.now() + token.expiresIn * 1000,
        refreshToken: token.refreshToken || auth.refreshToken,
    };
    await saveAuth();
    return token.accessToken;
}

async function withToken<T>(
    operation: (accessToken: string) => Promise<T>
): Promise<T> {
    const token = await ensureAccessToken();
    try {
        return await operation(token);
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
            const fresh = await ensureAccessToken(true);
            return operation(fresh);
        }
        throw error;
    }
}

async function syncFromServer(): Promise<void> {
    const current = requireSession();
    const raw = await withToken((token) =>
        fetchSync(current.auth.serverUrl, token)
    );
    const profileId =
        typeof raw.profile?.id === "string" && raw.profile.id
            ? raw.profile.id
            : null;
    if (profileId && current.auth.userId !== profileId) {
        auth = { ...current.auth, userId: profileId };
        await saveAuth();
    }
    const items = await decryptCiphers(
        current.userKey,
        raw.ciphers,
        raw.profile
    );
    const folders = await decryptFolders(current.userKey, raw.folders);
    const syncedAt = Date.now();
    cache = { syncedAt, raw };
    session = {
        ...current.session,
        items,
        folders,
        syncedAt,
        email: current.auth.email,
        serverUrl: current.auth.serverUrl,
    };
    await saveCache();
    await saveSession();
}

async function lockVault(): Promise<void> {
    await clearSession();
}

async function signIn(input: {
    serverUrl: string;
    email: string;
    password: string;
    twoFactor?: { provider: number; token: string };
}): Promise<VaultSnapshot & { syncError?: string | null }> {
    const serverUrl = normalizeServerUrl(input.serverUrl);
    const email = input.email.trim().toLowerCase();
    if (!email)
        throw new VaultError("invalid-email", "Enter your email address");
    if (!input.password)
        throw new VaultError("invalid-password", "Enter your master password");

    const pre = await prelogin(serverUrl, email);
    const kdf = {
        kdf: pre.kdf,
        iterations: pre.kdfIterations,
        memory: pre.kdfMemory,
        parallelism: pre.kdfParallelism,
    };
    const masterKey = await deriveMasterKey(input.password, email, kdf);
    const masterPasswordHash = await hashMasterPassword(
        masterKey,
        input.password
    );
    const deviceId = settings.deviceId ?? crypto.randomUUID();
    if (!settings.deviceId) {
        settings.deviceId = deviceId;
        await saveSettings();
    }

    const token = await apiLogin({
        baseUrl: serverUrl,
        email,
        masterPasswordHash,
        deviceId,
        deviceName: "Helium",
        twoFactor: input.twoFactor
            ? { ...input.twoFactor, remember: false }
            : undefined,
    });
    if (!token.key) {
        throw new VaultError(
            "missing-key",
            "The server did not return your account key"
        );
    }
    const stretched = await stretchMasterKey(masterKey);
    let userKeyBytes: Bytes;
    try {
        userKeyBytes = await decryptBytes(stretched, token.key);
    } catch {
        throw new VaultError(
            "key-decrypt-failed",
            "Could not unlock your vault key with that master password"
        );
    }
    const newKey = symmetricKeyFromBytes(userKeyBytes);

    auth = {
        serverUrl,
        email,
        deviceId,
        userId: null,
        refreshToken: token.refreshToken,
        protectedUserKey: token.key,
        kdf: kdf.kdf,
        kdfIterations: kdf.iterations,
        kdfMemory: kdf.memory ?? null,
        kdfParallelism: kdf.parallelism ?? null,
        accessToken: token.accessToken,
        accessTokenExpiresAt: Date.now() + token.expiresIn * 1000,
    };
    await saveAuth();
    settings.lastEmail = email;
    settings.lastServerUrl = serverUrl;
    await saveSettings();

    userKey = newKey;
    session = {
        userKey: bytesToB64(userKeyBytes),
        items: [],
        folders: [],
        email,
        serverUrl,
        syncedAt: 0,
        lastActive: Date.now(),
    };
    await saveSession();

    let syncError: string | null = null;
    try {
        await syncFromServer();
    } catch (error) {
        syncError = errorMessage(error);
    }
    await touch();
    return snapshot(syncError);
}

async function unlockVault(
    password: string
): Promise<VaultSnapshot & { syncError?: string | null }> {
    if (!auth) throw new VaultError("no-auth", "Sign in to your vault first");
    if (!password)
        throw new VaultError("invalid-password", "Enter your master password");
    const storedAuth = auth;
    const masterKey = await deriveMasterKey(password, storedAuth.email, {
        kdf: storedAuth.kdf,
        iterations: storedAuth.kdfIterations,
        memory: storedAuth.kdfMemory,
        parallelism: storedAuth.kdfParallelism,
    });
    const stretched = await stretchMasterKey(masterKey);
    let userKeyBytes: Bytes;
    try {
        userKeyBytes = await decryptBytes(
            stretched,
            storedAuth.protectedUserKey
        );
    } catch {
        throw new VaultError("bad-password", "Incorrect master password");
    }
    const newKey = symmetricKeyFromBytes(userKeyBytes);
    const items = cache
        ? await decryptCiphers(newKey, cache.raw.ciphers, cache.raw.profile)
        : [];
    const folders = cache
        ? await decryptFolders(newKey, cache.raw.folders)
        : [];

    userKey = newKey;
    session = {
        userKey: bytesToB64(userKeyBytes),
        items,
        folders,
        email: storedAuth.email,
        serverUrl: storedAuth.serverUrl,
        syncedAt: cache?.syncedAt ?? 0,
        lastActive: Date.now(),
    };
    await saveSession();

    let syncError: string | null = null;
    try {
        await syncFromServer();
    } catch (error) {
        syncError = errorMessage(error);
    }
    await touch();
    return snapshot(syncError);
}

async function resolveUserId(
    current: ReturnType<typeof requireSession>
): Promise<string> {
    const stored = current.auth.userId ?? cache?.raw.profile?.id ?? null;
    if (stored) {
        if (current.auth.userId !== stored) {
            auth = { ...current.auth, userId: stored };
            await saveAuth();
        }
        return stored;
    }
    await syncFromServer();
    const refreshed = auth?.userId ?? cache?.raw.profile?.id ?? null;
    if (!refreshed) {
        throw new VaultError(
            "missing-user-id",
            "Could not determine your account id. Sync and try again."
        );
    }
    return refreshed;
}

async function saveItem(
    input: ItemInput
): Promise<VaultSnapshot & { syncError?: string | null }> {
    const current = requireSession();
    const name = input.name.trim();
    if (!name) throw new VaultError("invalid-name", "Give this item a name");
    if (
        input.type !== CipherType.Login &&
        input.type !== CipherType.Card &&
        input.type !== CipherType.Identity
    ) {
        throw new VaultError(
            "invalid-type",
            "Only login, card, and identity items are supported"
        );
    }
    const existing = input.id
        ? current.session.items.find((item) => item.id === input.id)
        : undefined;
    if (existing?.organizationId) {
        throw new VaultError(
            "organization-item",
            "Items shared with an organization can't be edited here"
        );
    }
    const merged = existing ? mergeItemInput(existing, input) : input;
    if (merged.type === CipherType.Login) {
        const login = merged.login ?? {};
        const hasSecret = Boolean(
            login.password ||
            login.username ||
            (login.uris ?? []).some((uri) => uri.trim())
        );
        if (!hasSecret)
            throw new VaultError(
                "empty-login",
                "Add a username, password, or website"
            );
    }
    const payload = await encryptItemInput(
        current.userKey,
        {
            ...merged,
            name,
        },
        await resolveUserId(current)
    );
    await withToken(async (token) => {
        if (input.id) {
            await updateCipher(
                current.auth.serverUrl,
                token,
                input.id,
                payload
            );
        } else {
            await createCipher(current.auth.serverUrl, token, payload);
        }
    });
    await syncFromServer();
    await touch();
    return snapshot();
}

async function deleteItem(
    id: string
): Promise<VaultSnapshot & { syncError?: string | null }> {
    const current = requireSession();
    await withToken((token) => deleteCipher(current.auth.serverUrl, token, id));
    await syncFromServer();
    await touch();
    return snapshot();
}

function loginMatches(url: string): LoginMatch[] {
    if (!session) return [];
    const host = hostOfUrl(url);
    if (!host) return [];
    const scored: { score: number; item: VaultItem; order: number }[] = [];
    session.items.forEach((item, order) => {
        if (item.type !== CipherType.Login || !item.login) return;
        const score = bestUriScoreForUrl(item.login.uris, url);
        if (score > 0) scored.push({ score, item, order });
    });
    scored.sort((a, b) => b.score - a.score || a.order - b.order);
    return scored.slice(0, MAX_MATCHES).map(({ item }) => {
        const uris = item.login?.uris ?? [];
        let bestUri: string | null = null;
        let best = 0;
        for (const uri of uris) {
            const score = matchScoreForUrl(uri, url);
            if (score > best) {
                best = score;
                bestUri = uri;
            }
        }
        return {
            id: item.id,
            name: item.name,
            username: item.login?.username ?? "",
            siteUrl: bestUri,
        };
    });
}

function identityMatches(): IdentityMatch[] {
    if (!session) return [];
    return session.items
        .filter(
            (
                item
            ): item is VaultItem & {
                identity: NonNullable<VaultItem["identity"]>;
            } => item.type === CipherType.Identity && item.identity !== null
        )
        .slice(0, MAX_MATCHES)
        .map((item) => ({
            id: item.id,
            name: item.name,
            email: item.identity?.email ?? "",
        }));
}

function cardMatches(): CardMatch[] {
    if (!session) return [];
    return session.items
        .filter(
            (
                item
            ): item is VaultItem & {
                card: NonNullable<VaultItem["card"]>;
            } => item.type === CipherType.Card && item.card !== null
        )
        .slice(0, MAX_MATCHES)
        .map((item) => ({
            id: item.id,
            name: item.name,
            summary: item.card ? cardSummary(item.card) : "",
        }));
}

function findBasicAuthMatches(url: string): Array<{
    id: string;
    name: string;
    username: string;
    password: string;
    siteUrl: string | null;
}> {
    if (!session) return [];
    const host = hostOfUrl(url);
    if (!host) return [];
    const scored: {
        score: number;
        order: number;
        item: VaultItem;
    }[] = [];
    session.items.forEach((item, order) => {
        if (item.type !== CipherType.Login || !item.login) return;
        if (!item.login.username || !item.login.password) return;
        const score = bestUriScoreForUrl(item.login.uris, url);
        if (score > 0) scored.push({ score, order, item });
    });
    scored.sort((a, b) => b.score - a.score || a.order - b.order);
    return scored.slice(0, MAX_MATCHES).map(({ item }) => {
        const uris = item.login?.uris ?? [];
        let siteUrl: string | null = null;
        let best = 0;
        for (const uri of uris) {
            const score = matchScoreForUrl(uri, url);
            if (score > best) {
                best = score;
                siteUrl = uri;
            }
        }
        return {
            id: item.id,
            name: item.name,
            username: item.login?.username ?? "",
            password: item.login?.password ?? "",
            siteUrl,
        };
    });
}

function status(): VaultStatus {
    return {
        state: session ? "unlocked" : auth ? "locked" : "setup",
        email: auth?.email ?? settings.lastEmail ?? null,
        serverUrl: auth?.serverUrl ?? settings.lastServerUrl ?? "",
        syncedAt: session?.syncedAt || cache?.syncedAt || null,
        lockTimeoutMinutes: settings.lockTimeoutMinutes,
        hasCachedVault: Boolean(cache),
    };
}

async function handleVaultLock(): Promise<VaultStatus> {
    await lockVault();
    return status();
}

async function handleVaultLogout(): Promise<VaultStatus> {
    await clearSession();
    await clearGeneratorHistory();
    auth = null;
    cache = null;
    await Promise.all([saveAuth(), saveCache()]);
    return status();
}

async function handleVaultSync(): Promise<
    VaultSnapshot & { syncError?: string | null }
> {
    requireSession();
    await touch();
    await syncFromServer();
    return snapshot();
}

async function handleVaultList(): Promise<
    VaultSnapshot & { syncError?: string | null }
> {
    requireSession();
    await touch();
    return snapshot();
}

async function handleSaveGenerated(
    request: Extract<VaultRequest, { type: "vault.saveGenerated" }>,
    senderUrl: string | undefined
): Promise<VaultSnapshot & { syncError?: string | null }> {
    let uri = senderUrl ?? request.uri;
    try {
        const parsed = new URL(uri);
        uri = `${parsed.origin}${parsed.pathname}`;
    } catch {
        uri = "";
    }
    const host = hostOfUrl(uri);
    const name = host ? host.replace(/^www\./, "") : "New login";
    return saveItem({
        type: CipherType.Login,
        name,
        login: {
            username: request.username,
            password: request.password,
            uris: uri ? [uri] : [],
        },
    });
}

async function handleUpdatePassword(
    request: Extract<VaultRequest, { type: "vault.updatePassword" }>,
    senderUrl: string | undefined
): Promise<VaultSnapshot & { syncError?: string | null }> {
    const current = requireSession();
    const pageUrl = senderUrl ?? "";
    const item = current.session.items.find(
        (entry) => entry.id === request.id
    );
    if (!item || item.type !== CipherType.Login || !item.login) {
        throw new VaultError(
            "not-found",
            "That login is no longer in your vault"
        );
    }
    if (bestUriScoreForUrl(item.login.uris, pageUrl) < 2) {
        throw new VaultError(
            "not-found",
            "That login does not match this site"
        );
    }
    return saveItem({
        id: item.id,
        type: CipherType.Login,
        name: item.name,
        notes: item.notes,
        favorite: item.favorite,
        folderId: item.folderId,
        login: {
            username: item.login.username,
            password: request.password,
            totp: item.login.totp,
            uris: item.login.uris,
        },
    });
}

async function handleVaultMatches(
    request: Extract<VaultRequest, { type: "vault.matches" }>,
    senderUrl: string | undefined
): Promise<LoginMatch[] | IdentityMatch[] | CardMatch[]> {
    if (!session) return [];
    if (request.kind === "login") return loginMatches(senderUrl ?? "");
    if (request.kind === "card") return cardMatches();
    return identityMatches();
}

async function handleVaultReveal(
    request: Extract<VaultRequest, { type: "vault.reveal" }>,
    senderUrl: string | undefined
): Promise<RevealedSecret> {
    const current = requireSession();
    await touch();
    const item = current.session.items.find((entry) => entry.id === request.id);
    if (!item) {
        throw new VaultError("not-found", "That item is no longer in your vault");
    }
    if (request.kind === "login") {
        const pageUrl = senderUrl ?? "";
        if (
            !item.login ||
            item.type !== CipherType.Login ||
            bestUriScoreForUrl(item.login.uris, pageUrl) <= 0
        ) {
            throw new VaultError(
                "not-found",
                "That login does not match this site"
            );
        }
        return {
            kind: "login",
            username: item.login.username,
            password: item.login.password,
        };
    }
    if (request.kind === "card") {
        if (item.type !== CipherType.Card || !item.card) {
            throw new VaultError("not-found", "That card is unavailable");
        }
        return { kind: "card", card: item.card };
    }
    if (item.type !== CipherType.Identity || !item.identity) {
        throw new VaultError("not-found", "That identity is unavailable");
    }
    return { kind: "identity", identity: item.identity };
}

async function handleVaultSettings(
    lockTimeoutMinutes: number
): Promise<{ lockTimeoutMinutes: number }> {
    settings.lockTimeoutMinutes = Math.max(
        0,
        Math.min(1440, Math.round(lockTimeoutMinutes))
    );
    await saveSettings();
    if (settings.lockTimeoutMinutes === 0) {
        await persistUnlocked();
    } else {
        await dropUnlocked();
    }
    await scheduleLock();
    return { lockTimeoutMinutes: settings.lockTimeoutMinutes };
}

async function dispatchVaultRequest(
    request: VaultRequest,
    senderUrl: string | undefined
): Promise<VaultResponse> {
    switch (request.type) {
        case "vault.status":
            return { ok: true, data: status() };
        case "vault.login":
            return {
                ok: true,
                data: await signIn({
                    serverUrl: request.serverUrl,
                    email: request.email,
                    password: request.password,
                    twoFactor: request.twoFactor,
                }),
            };
        case "vault.unlock":
            return { ok: true, data: await unlockVault(request.password) };
        case "vault.lock":
            return { ok: true, data: await handleVaultLock() };
        case "vault.logout":
            return { ok: true, data: await handleVaultLogout() };
        case "vault.sync":
            return { ok: true, data: await handleVaultSync() };
        case "vault.list":
            return { ok: true, data: await handleVaultList() };
        case "vault.saveItem":
            return { ok: true, data: await saveItem(request.item) };
        case "vault.deleteItem":
            return { ok: true, data: await deleteItem(request.id) };
        case "vault.saveGenerated":
            return {
                ok: true,
                data: await handleSaveGenerated(request, senderUrl),
            };
        case "vault.updatePassword":
            return {
                ok: true,
                data: await handleUpdatePassword(request, senderUrl),
            };
        case "vault.deletePasskey":
            return {
                ok: true,
                data: await deletePasskey(request.id, request.credentialId),
            };
        case "vault.matches":
            return {
                ok: true,
                data: await handleVaultMatches(request, senderUrl),
            };
        case "vault.reveal":
            return {
                ok: true,
                data: await handleVaultReveal(request, senderUrl),
            };
        case "vault.settings":
            return {
                ok: true,
                data: await handleVaultSettings(request.lockTimeoutMinutes),
            };
        default:
            return { ok: false, error: "Unknown request" };
    }
}

function vaultErrorResponse(error: unknown): VaultResponse {
    if (error instanceof TwoFactorRequiredError) {
        return {
            ok: false,
            error: "Two-factor authentication is required",
            code: "two-factor-required",
            twoFactor: { methods: error.methods, token: error.token },
        };
    }
    if (error instanceof VaultError) {
        return { ok: false, error: error.message, code: error.code };
    }
    if (error instanceof ApiError) {
        const code = error.status === 401 ? "session-expired" : "api-error";
        const message =
            error.status === 401 && !/password|credential/i.test(error.message)
                ? "Your session expired. Sign in again."
                : error.message;
        return { ok: false, error: message, code };
    }
    return { ok: false, error: errorMessage(error) };
}

export async function handleVaultRequest(
    request: VaultRequest,
    senderUrl?: string
): Promise<VaultResponse> {
    try {
        await load();
        return await dispatchVaultRequest(request, senderUrl);
    } catch (error) {
        return vaultErrorResponse(error);
    }
}

export async function handleBasicAuth(
    url: string,
    scheme: string | undefined
): Promise<{ username: string; password: string } | null> {
    if (scheme && scheme !== "basic") return null;
    await load();
    if (!session) return null;
    const timeout = timeoutMs();
    if (timeout > 0 && Date.now() - session.lastActive >= timeout) {
        await lockVault();
        return null;
    }
    const matches = findBasicAuthMatches(url);
    if (matches.length === 0) return null;
    const credential = await requestBasicAuthApproval({
        url,
        host: hostOfUrl(url) ?? url,
        matches,
    });
    return credential
        ? { username: credential.username, password: credential.password }
        : null;
}

export async function restoreVaultOnStartup(): Promise<void> {
    await load();
    if (session) await scheduleLock();
}

export function isUnlocked(): boolean {
    return session !== null;
}

function passkeyError(name: string, message: string): Error {
    const error = new Error(message);
    error.name = name;
    return error;
}

function normalizePasskeyError(error: unknown): Error {
    if (
        error instanceof Error &&
        error.name &&
        error.name !== "Error" &&
        error.name !== "VaultError"
    ) {
        return error;
    }
    const message = error instanceof Error ? error.message : String(error);
    const code = (error as { code?: string } | null)?.code;
    return passkeyError(
        "NotAllowedError",
        code === "locked" ? "Unlock your vault first" : message
    );
}

async function deletePasskey(
    id: string,
    credentialId: string
): Promise<VaultSnapshot & { syncError?: string | null }> {
    const current = requireSession();
    const item = current.session.items.find((entry) => entry.id === id);
    if (!item || item.type !== CipherType.Login || !item.login) {
        throw new VaultError(
            "not-found",
            "That login is no longer in your vault"
        );
    }
    const existing = item.passkeys ?? [];
    const remaining = existing.filter(
        (passkey) => passkey.credentialId !== credentialId
    );
    if (remaining.length === existing.length) {
        throw new VaultError(
            "not-found",
            "That passkey is no longer in your vault"
        );
    }
    return saveItem({
        id: item.id,
        type: CipherType.Login,
        name: item.name,
        notes: item.notes,
        favorite: item.favorite,
        folderId: item.folderId,
        login: {
            username: item.login.username,
            password: item.login.password,
            totp: item.login.totp,
            uris: item.login.uris,
        },
        passkeys: remaining,
    });
}

function rpIdForRequest(requested: string | undefined, origin: string): string {
    let hostname: string;
    try {
        hostname = new URL(origin).hostname.toLowerCase();
    } catch {
        throw passkeyError("SecurityError", "Invalid origin");
    }
    const rpId = (requested || hostname).toLowerCase();
    if (!isValidRpId(rpId, origin)) {
        throw passkeyError(
            "SecurityError",
            "The relying party ID is not valid for this origin"
        );
    }
    return rpId;
}

function credentialIdMatches(
    encodedId: string | undefined,
    storedId: string
): boolean {
    if (!encodedId) return false;
    try {
        return webauthnBytesEqual(
            b64UrlToBytes(encodedId),
            credentialIdBytes(storedId)
        );
    } catch {
        return false;
    }
}

interface PasskeyMatch {
    cipherId: string;
    name: string;
    userName: string;
    credentialId: string;
    rpName: string;
    uri: string | null;
    rpId: string;
    passkey: PasskeyRecord;
}

function loginChoiceForItem(item: VaultItem): PasskeyChoice {
    return {
        id: item.id,
        name: item.name,
        username: item.login?.username ?? "",
        uri: item.login?.uris[0] ?? null,
    };
}

function loginChoicesForHost(host: string, rpId: string): PasskeyChoice[] {
    if (!session) return [];
    const scored: { score: number; choice: PasskeyChoice }[] = [];
    for (const item of session.items) {
        if (item.type !== CipherType.Login || !item.login) continue;
        let score = 0;
        if (item.passkeys?.some((passkey) => passkey.rpId === rpId)) {
            score = 4;
        } else {
            score = bestUriScore(item.login.uris, host);
        }
        if (score > 0) {
            scored.push({ score, choice: loginChoiceForItem(item) });
        }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 5).map((entry) => entry.choice);
}

export async function searchPasskeyChoices(
    query: string
): Promise<PasskeyChoice[]> {
    await load();
    if (!session) return [];
    const needle = query.trim().toLowerCase();
    const choices: PasskeyChoice[] = [];
    for (const item of session.items) {
        if (item.type !== CipherType.Login || !item.login) continue;
        if (needle) {
            const haystack = [
                item.name,
                item.login.username,
                ...item.login.uris,
            ]
                .join(" ")
                .toLowerCase();
            if (!haystack.includes(needle)) continue;
        }
        choices.push(loginChoiceForItem(item));
    }
    choices.sort((a, b) => a.name.localeCompare(b.name));
    return choices.slice(0, 25);
}

function assertNotExcluded(rpId: string, exclude: { id?: string }[]): void {
    if (!session || exclude.length === 0) return;
    const existing = session.items.some(
        (item) =>
            item.type === CipherType.Login &&
            item.passkeys?.some(
                (passkey) =>
                    passkey.rpId === rpId &&
                    exclude.some((credential) =>
                        credentialIdMatches(credential.id, passkey.credentialId)
                    )
            )
    );
    if (existing) {
        throw passkeyError(
            "InvalidStateError",
            "A passkey for this site already exists in your vault"
        );
    }
}

function findPasskeyMatches(
    rpId: string,
    allow: { id?: string }[]
): PasskeyMatch[] {
    if (!session) return [];
    const matches: PasskeyMatch[] = [];
    for (const item of session.items) {
        if (item.type !== CipherType.Login || !item.login || !item.passkeys) {
            continue;
        }
        for (const passkey of item.passkeys) {
            if (passkey.rpId !== rpId) continue;
            if (
                allow.length > 0 &&
                !allow.some((credential) =>
                    credentialIdMatches(credential.id, passkey.credentialId)
                )
            ) {
                continue;
            }
            matches.push({
                cipherId: item.id,
                name: item.name,
                userName: passkey.userName || item.login.username,
                credentialId: passkey.credentialId,
                rpName: passkey.rpName || passkey.rpId,
                uri: item.login.uris[0] ?? null,
                rpId,
                passkey,
            });
        }
    }
    return matches;
}

async function createPasskeyAssertion(
    match: PasskeyMatch,
    options: SerializedPublicKeyCredentialRequestOptions,
    origin: string
): Promise<PasskeyAssertionResult> {
    const passkey = match.passkey;
    const algorithm = algorithmFromRecord(
        passkey.keyAlgorithm,
        passkey.keyCurve
    );
    let counter = passkey.counter;
    if (counter > 0) {
        counter += 1;
        const item = session?.items.find(
            (entry) => entry.id === match.cipherId
        );
        if (item?.login && !item.organizationId) {
            await saveItem({
                id: item.id,
                type: CipherType.Login,
                name: item.name,
                notes: item.notes,
                favorite: item.favorite,
                folderId: item.folderId,
                login: {
                    username: item.login.username,
                    password: item.login.password,
                    totp: item.login.totp,
                    uris: item.login.uris,
                },
                passkeys: (item.passkeys ?? []).map((entry) =>
                    entry.credentialId === passkey.credentialId
                        ? { ...entry, counter }
                        : entry
                ),
            });
        }
    }

    const authData = await buildAuthData({
        rpId: match.rpId,
        flags: { userPresent: true, userVerified: true },
        counter,
    });
    const clientData = clientDataJson(
        "webauthn.get",
        options.challenge ?? "",
        origin
    );
    const clientDataHash = await sha256(clientData);
    const signedData = concatBytes(authData, clientDataHash) as BufferSource;
    const keyText = passkey.keyValue.trim();
    const keyData = decodeB64Data(
        keyText.startsWith("-----BEGIN")
            ? keyText
                  .split(/\r?\n/)
                  .filter((line) => !line.startsWith("-----"))
                  .join("")
            : keyText
    ) as BufferSource;
    let signature: Uint8Array;
    if (algorithm.alg === -8) {
        const privateKey = await crypto.subtle.importKey(
            "pkcs8",
            keyData,
            { name: "Ed25519" },
            false,
            ["sign"]
        );
        signature = new Uint8Array(
            await crypto.subtle.sign(
                { name: "Ed25519" },
                privateKey,
                signedData
            )
        );
    } else if (algorithm.alg === -257) {
        const privateKey = await crypto.subtle.importKey(
            "pkcs8",
            keyData,
            { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
            false,
            ["sign"]
        );
        signature = new Uint8Array(
            await crypto.subtle.sign(
                { name: "RSASSA-PKCS1-v1_5" },
                privateKey,
                signedData
            )
        );
    } else {
        const privateKey = await crypto.subtle.importKey(
            "pkcs8",
            keyData,
            { name: "ECDSA", namedCurve: passkey.keyCurve || "P-256" },
            false,
            ["sign"]
        );
        const rawSignature = new Uint8Array(
            await crypto.subtle.sign(
                { name: "ECDSA", hash: "SHA-256" },
                privateKey,
                signedData
            )
        );
        signature = p1363ToDer(rawSignature);
    }

    let userHandle: string | null = null;
    if (passkey.userHandle) {
        try {
            userHandle = bytesToB64Url(decodeB64Data(passkey.userHandle));
        } catch {
            userHandle = null;
        }
    }
    return {
        credentialId: bytesToB64Url(credentialIdBytes(passkey.credentialId)),
        clientDataJSON: bytesToB64Url(clientData),
        authenticatorData: bytesToB64Url(authData),
        signature: bytesToB64Url(signature),
        userHandle,
    };
}

interface PasskeyKeyMaterial {
    pkcs8: Uint8Array<ArrayBuffer>;
    spki: Uint8Array<ArrayBuffer>;
    coseKey: Uint8Array;
    keyAlgorithm: string;
}

async function generatePasskeyKeyMaterial(
    algorithm: PasskeyAlgorithm
): Promise<PasskeyKeyMaterial> {
    if (algorithm.alg === -8) {
        const keyPair = (await crypto.subtle.generateKey(
            { name: "Ed25519" },
            true,
            ["sign", "verify"]
        )) as CryptoKeyPair;
        const pkcs8 = new Uint8Array(
            await crypto.subtle.exportKey("pkcs8", keyPair.privateKey)
        );
        const spki = new Uint8Array(
            await crypto.subtle.exportKey("spki", keyPair.publicKey)
        );
        const jwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
        return {
            pkcs8,
            spki,
            coseKey: coseKeyEd25519(b64UrlToBytes(jwk.x ?? "")),
            keyAlgorithm: "EdDSA",
        };
    }
    if (algorithm.alg === -257) {
        const keyPair = (await crypto.subtle.generateKey(
            {
                name: "RSASSA-PKCS1-v1_5",
                modulusLength: 2048,
                publicExponent: new Uint8Array([1, 0, 1]),
                hash: "SHA-256",
            },
            true,
            ["sign", "verify"]
        )) as CryptoKeyPair;
        const pkcs8 = new Uint8Array(
            await crypto.subtle.exportKey("pkcs8", keyPair.privateKey)
        );
        const spki = new Uint8Array(
            await crypto.subtle.exportKey("spki", keyPair.publicKey)
        );
        const jwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
        return {
            pkcs8,
            spki,
            coseKey: coseKeyRs256(
                b64UrlToBytes(jwk.n ?? ""),
                b64UrlToBytes(jwk.e ?? "")
            ),
            keyAlgorithm: "RSASSA-PKCS1-v1_5",
        };
    }
    const keyPair = (await crypto.subtle.generateKey(
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["sign", "verify"]
    )) as CryptoKeyPair;
    const pkcs8 = new Uint8Array(
        await crypto.subtle.exportKey("pkcs8", keyPair.privateKey)
    );
    const spki = new Uint8Array(
        await crypto.subtle.exportKey("spki", keyPair.publicKey)
    );
    const jwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
    return {
        pkcs8,
        spki,
        coseKey: coseKeyEs256(
            b64UrlToBytes(jwk.x ?? ""),
            b64UrlToBytes(jwk.y ?? "")
        ),
        keyAlgorithm: "ECDSA",
    };
}

async function persistPasskeyOnCipher(
    decision: PasskeyDecision,
    record: PasskeyRecord,
    context: { rpName: string; origin: string }
): Promise<void> {
    if (decision.cipherId) {
        const current = requireSession();
        const existing = current.session.items.find(
            (item) => item.id === decision.cipherId
        );
        if (
            !existing ||
            existing.type !== CipherType.Login ||
            !existing.login
        ) {
            throw passkeyError(
                "NotAllowedError",
                "The selected login no longer exists"
            );
        }
        await saveItem({
            id: existing.id,
            type: CipherType.Login,
            name: existing.name,
            notes: existing.notes,
            favorite: existing.favorite,
            folderId: existing.folderId,
            login: {
                username: existing.login.username || record.userName,
                password: existing.login.password,
                totp: existing.login.totp,
                uris:
                    existing.login.uris.length > 0
                        ? existing.login.uris
                        : [context.origin],
            },
            passkeys: [...(existing.passkeys ?? []), record],
        });
        return;
    }
    const name = decision.name?.trim() || context.rpName || record.rpId;
    const username = decision.username?.trim() || record.userName;
    await saveItem({
        type: CipherType.Login,
        name,
        login: {
            username,
            password: "",
            uris: [context.origin],
        },
        passkeys: [record],
    });
}

interface ConditionalPasskeyRequest {
    requestId: string;
    tabId: number | undefined;
    frameId: number | undefined;
    origin: string;
    rpId: string;
    options: SerializedPublicKeyCredentialRequestOptions;
    createdAt: number;
    cleanup: () => void;
    resolve: (result: PasskeyAssertionResult) => void;
    reject: (error: Error) => void;
}

const conditionalRequests = new Map<string, ConditionalPasskeyRequest>();
const CONDITIONAL_TTL_MS = 10 * 60_000;

function takeConditionalRequest(
    requestId: string
): ConditionalPasskeyRequest | null {
    const entry = conditionalRequests.get(requestId);
    if (!entry) return null;
    conditionalRequests.delete(requestId);
    entry.cleanup();
    return entry;
}

function pruneConditionalRequests(): void {
    const now = Date.now();
    for (const requestId of Array.from(conditionalRequests.keys())) {
        const entry = conditionalRequests.get(requestId);
        if (!entry || now - entry.createdAt <= CONDITIONAL_TTL_MS) continue;
        takeConditionalRequest(requestId)?.reject(
            passkeyError("NotAllowedError", "The passkey request expired")
        );
    }
}

function registerConditionalRequest(
    options: SerializedPublicKeyCredentialRequestOptions,
    origin: string,
    rpId: string,
    context: PasskeyRequestContext
): Promise<PasskeyAssertionResult> {
    if (context.signal?.aborted) {
        return Promise.reject(
            passkeyError("AbortError", "The passkey request was aborted")
        );
    }
    const requestId = context.requestId ?? crypto.randomUUID();
    const sameScope = Array.from(conditionalRequests.values()).filter(
        (entry) =>
            entry.tabId === context.tabId &&
            entry.frameId === context.frameId &&
            entry.origin === origin
    ).length;
    if (conditionalRequests.size >= 64 || sameScope >= 4) {
        return Promise.reject(
            passkeyError("NotAllowedError", "Too many passkey requests")
        );
    }
    const existing = conditionalRequests.get(requestId);
    if (
        existing &&
        (existing.tabId !== context.tabId ||
            existing.frameId !== context.frameId ||
            existing.origin !== origin)
    ) {
        return Promise.reject(
            passkeyError("NotAllowedError", "That passkey request is in use")
        );
    }
    return new Promise((resolve, reject) => {
        const onAbort = () => {
            takeConditionalRequest(requestId)?.reject(
                passkeyError("AbortError", "The passkey request was aborted")
            );
        };
        conditionalRequests.set(requestId, {
            requestId,
            tabId: context.tabId,
            frameId: context.frameId,
            origin,
            rpId,
            options,
            createdAt: Date.now(),
            cleanup: () =>
                context.signal?.removeEventListener("abort", onAbort),
            resolve,
            reject,
        });
        context.signal?.addEventListener("abort", onAbort, { once: true });
    });
}

export async function listConditionalPasskeys(context: {
    tabId?: number;
    frameId?: number;
    origin: string;
}): Promise<ConditionalPasskeyChoice[]> {
    await load();
    pruneConditionalRequests();
    if (!session) return [];
    const result: ConditionalPasskeyChoice[] = [];
    for (const entry of conditionalRequests.values()) {
        if (entry.tabId !== context.tabId) continue;
        if (entry.frameId !== context.frameId) continue;
        if (entry.origin !== context.origin) continue;
        if (!isValidRpId(entry.rpId, context.origin)) continue;
        for (const match of findPasskeyMatches(
            entry.rpId,
            entry.options.allowCredentials ?? []
        )) {
            result.push({
                requestId: entry.requestId,
                credentialId: match.credentialId,
                cipherId: match.cipherId,
                name: match.name,
                userName: match.userName,
                rpName: match.rpName,
                uri: match.uri,
            });
        }
    }
    return result;
}

export async function chooseConditionalPasskey(
    requestId: string,
    credentialId: string,
    cipherId: string,
    context: { tabId?: number; frameId?: number; origin: string }
): Promise<void> {
    await load();
    pruneConditionalRequests();
    const entry = conditionalRequests.get(requestId);
    if (!entry) {
        throw passkeyError("NotAllowedError", "This passkey request expired");
    }
    if (
        entry.tabId !== context.tabId ||
        entry.frameId !== context.frameId ||
        entry.origin !== context.origin ||
        !isValidRpId(entry.rpId, context.origin)
    ) {
        throw passkeyError(
            "NotAllowedError",
            "This passkey request is not available here"
        );
    }
    try {
        requireSession();
        const match = findPasskeyMatches(
            entry.rpId,
            entry.options.allowCredentials ?? []
        ).find(
            (candidate) =>
                candidate.cipherId === cipherId &&
                candidate.credentialId === credentialId
        );
        if (!match) {
            throw passkeyError(
                "NotAllowedError",
                "That passkey is no longer in your vault"
            );
        }
        const result = await createPasskeyAssertion(
            match,
            entry.options,
            entry.origin
        );
        takeConditionalRequest(requestId)?.resolve(result);
    } catch (error) {
        const failure = normalizePasskeyError(error);
        takeConditionalRequest(requestId)?.reject(failure);
        throw failure;
    }
}

export function clearConditionalPasskeys(tabId?: number): void {
    for (const requestId of Array.from(conditionalRequests.keys())) {
        const entry = conditionalRequests.get(requestId);
        if (!entry) continue;
        if (tabId !== undefined && entry.tabId !== tabId) continue;
        takeConditionalRequest(requestId)?.reject(
            passkeyError("AbortError", "The page is no longer available")
        );
    }
}

export interface ConditionalPasskeyChoice {
    requestId: string;
    credentialId: string;
    cipherId: string;
    name: string;
    userName: string;
    rpName: string;
    uri: string | null;
}

export interface PasskeyRequestContext {
    requestId?: string;
    signal?: AbortSignal;
    tabId?: number;
    frameId?: number;
    conditional?: boolean;
}

interface ParsedCreationOptions {
    options: SerializedPublicKeyCredentialCreationOptions;
    challenge: string;
    rpId: string;
    algorithm: PasskeyAlgorithm;
    rpName: string;
    userName: string;
    userDisplayName: string;
    userIdRaw: Uint8Array;
    exclude: NonNullable<
        SerializedPublicKeyCredentialCreationOptions["excludeCredentials"]
    >;
}

function parseCreationOptions(
    rawOptions: unknown,
    origin: string
): ParsedCreationOptions {
    const options = (rawOptions ??
        {}) as SerializedPublicKeyCredentialCreationOptions;
    if (!options.challenge) {
        throw passkeyError("NotSupportedError", "Missing challenge");
    }
    const rpId = rpIdForRequest(options.rp?.id, origin);
    const algorithm = selectPasskeyAlgorithm(options.pubKeyCredParams);
    if (!algorithm) {
        throw passkeyError(
            "NotSupportedError",
            "No supported public-key algorithm"
        );
    }
    const rpName = options.rp?.name || rpId;
    const userName = options.user?.name || "";
    const userDisplayName = options.user?.displayName || "";
    const userIdRaw = options.user?.id
        ? b64UrlToBytes(options.user.id)
        : new Uint8Array(0);
    const exclude = options.excludeCredentials ?? [];
    return {
        options,
        challenge: options.challenge,
        rpId,
        algorithm,
        rpName,
        userName,
        userDisplayName,
        userIdRaw,
        exclude,
    };
}

function buildCreationPendingData(params: {
    locked: boolean;
    email: string | null;
    rpId: string;
    rpName: string;
    userName: string;
    userDisplayName: string;
    host: string;
    choices: PasskeyChoice[];
}): PendingPasskeyData {
    return {
        mode: "create",
        locked: params.locked,
        email: params.email,
        rpId: params.rpId,
        rpName: params.rpName,
        userName: params.userName,
        userDisplayName: params.userDisplayName,
        host: params.host,
        choices: params.choices,
    };
}

function assertPasskeyApproved(
    decision: PasskeyDecision,
    context: PasskeyRequestContext,
    cancelledMessage: string
): void {
    if (decision.approved) return;
    if (context.signal?.aborted) {
        throw passkeyError("AbortError", "The passkey request was aborted");
    }
    if (decision.error) {
        throw passkeyError(decision.error.name, decision.error.message);
    }
    throw passkeyError("NotAllowedError", cancelledMessage);
}

async function buildNewPasskey(
    algorithm: PasskeyAlgorithm,
    params: {
        rpId: string;
        rpName: string;
        userName: string;
        userDisplayName: string;
        userIdRaw: Uint8Array;
    }
): Promise<{
    credentialId: string;
    record: PasskeyRecord;
    keyMaterial: PasskeyKeyMaterial;
}> {
    const keyMaterial = await generatePasskeyKeyMaterial(algorithm);
    const credentialId = crypto.randomUUID();
    const record: PasskeyRecord = {
        credentialId,
        keyType: "public-key",
        keyAlgorithm: keyMaterial.keyAlgorithm,
        keyCurve: algorithm.keyCurve,
        keyValue: bytesToB64Url(keyMaterial.pkcs8),
        rpId: params.rpId,
        userHandle:
            params.userIdRaw.length > 0
                ? bytesToB64Url(params.userIdRaw)
                : "",
        userName: params.userName,
        counter: 0,
        rpName: params.rpName,
        userDisplayName: params.userDisplayName,
        discoverable: true,
        creationDate: new Date().toISOString(),
    };
    return { credentialId, record, keyMaterial };
}

export async function handlePasskeyCreate(
    rawOptions: unknown,
    origin: string,
    context: PasskeyRequestContext = {}
): Promise<PasskeyCreationResult> {
    await load();
    const parsed = parseCreationOptions(rawOptions, origin);
    if (!session && !auth) {
        throw passkeyError("NotAllowedError", "Sign in to Vaultwarden first");
    }
    const email = auth?.email ?? null;
    const host = new URL(origin).host;
    const buildData = (): PendingPasskeyData =>
        buildCreationPendingData({
            locked: false,
            email,
            rpId: parsed.rpId,
            rpName: parsed.rpName,
            userName: parsed.userName,
            userDisplayName: parsed.userDisplayName,
            host,
            choices: loginChoicesForHost(host, parsed.rpId),
        });
    let initial: PendingPasskeyData;
    if (session) {
        assertNotExcluded(parsed.rpId, parsed.exclude);
        initial = buildData();
    } else {
        initial = buildCreationPendingData({
            locked: true,
            email,
            rpId: parsed.rpId,
            rpName: parsed.rpName,
            userName: parsed.userName,
            userDisplayName: parsed.userDisplayName,
            host,
            choices: [],
        });
    }

    const decision = await requestPasskeyApproval(initial, {
        requestId: context.requestId,
        signal: context.signal,
        onUnlock: async (password) => {
            await unlockVault(password);
            assertNotExcluded(parsed.rpId, parsed.exclude);
            return buildData();
        },
    });
    assertPasskeyApproved(decision, context, "Passkey creation was cancelled");

    const { credentialId, record, keyMaterial } = await buildNewPasskey(
        parsed.algorithm,
        {
            rpId: parsed.rpId,
            rpName: parsed.rpName,
            userName: parsed.userName,
            userDisplayName: parsed.userDisplayName,
            userIdRaw: parsed.userIdRaw,
        }
    );
    const authData = await buildAuthData({
        rpId: parsed.rpId,
        flags: { userPresent: true, userVerified: true },
        counter: 0,
        attested: { credentialId, coseKey: keyMaterial.coseKey },
    });
    const attestationObject = buildAttestationObject(authData);
    const clientData = clientDataJson(
        "webauthn.create",
        parsed.challenge,
        origin
    );
    try {
        await persistPasskeyOnCipher(decision, record, {
            rpName: parsed.rpName,
            origin,
        });
    } catch (error) {
        throw normalizePasskeyError(error);
    }

    return {
        credentialId: bytesToB64Url(credentialIdBytes(credentialId)),
        clientDataJSON: bytesToB64Url(clientData),
        attestationObject: bytesToB64Url(attestationObject),
        authenticatorData: bytesToB64Url(authData),
        publicKey: bytesToB64Url(keyMaterial.spki),
        publicKeyAlgorithm: parsed.algorithm.alg,
        transports: ["internal", "hybrid"],
    };
}

export async function handlePasskeyGet(
    rawOptions: unknown,
    origin: string,
    context: PasskeyRequestContext = {}
): Promise<PasskeyAssertionResult> {
    await load();
    const options = (rawOptions ??
        {}) as SerializedPublicKeyCredentialRequestOptions;
    if (!options.challenge) {
        throw passkeyError("NotSupportedError", "Missing challenge");
    }
    const rpId = rpIdForRequest(options.rpId, origin);
    if (context.conditional) {
        return registerConditionalRequest(options, origin, rpId, context);
    }
    const allow = options.allowCredentials ?? [];
    const buildMatches = () => findPasskeyMatches(rpId, allow);
    if (!session && !auth) {
        throw passkeyError("NotAllowedError", "Sign in to Vaultwarden first");
    }
    const host = new URL(origin).host;
    const email = auth?.email ?? null;
    const toChoice = (match: PasskeyMatch): PasskeyMatchChoice => ({
        cipherId: match.cipherId,
        name: match.name,
        userName: match.userName,
        credentialId: match.credentialId,
        rpName: match.rpName,
        uri: match.uri,
    });
    const buildData = (): {
        mode: "get";
        locked: false;
        email: string | null;
        rpId: string;
        host: string;
        matches: PasskeyMatchChoice[];
    } => ({
        mode: "get",
        locked: false,
        email,
        rpId,
        host,
        matches: buildMatches().map(toChoice),
    });
    let initial: PendingPasskeyData;
    if (session) {
        const matches = buildMatches();
        if (matches.length === 0) {
            throw passkeyError(
                "NotAllowedError",
                "No passkey found for this site"
            );
        }
        initial = {
            mode: "get",
            locked: false,
            email,
            rpId,
            host,
            matches: matches.map(toChoice),
        };
    } else {
        initial = { mode: "get", locked: true, email, rpId, host, matches: [] };
    }

    const decision = await requestPasskeyApproval(initial, {
        requestId: context.requestId,
        signal: context.signal,
        onUnlock: async (password) => {
            await unlockVault(password);
            const next = buildData();
            if (next.matches.length === 0) {
                throw passkeyError(
                    "NotAllowedError",
                    "No passkey found for this site"
                );
            }
            return next;
        },
    });
    if (!decision.approved) {
        if (context.signal?.aborted) {
            throw passkeyError("AbortError", "The passkey request was aborted");
        }
        if (decision.error) {
            throw passkeyError(decision.error.name, decision.error.message);
        }
        throw passkeyError("NotAllowedError", "Passkey request was cancelled");
    }
    const matches = buildMatches();
    const chosen =
        matches.find((entry) => entry.credentialId === decision.credentialId) ??
        matches[0];
    if (!chosen) {
        throw passkeyError(
            "NotAllowedError",
            "That passkey is no longer in your vault"
        );
    }
    try {
        return await createPasskeyAssertion(chosen, options, origin);
    } catch (error) {
        throw normalizePasskeyError(error);
    }
}
