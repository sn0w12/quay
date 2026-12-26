import {
    decryptBytes,
    decryptRsaOaep,
    decryptString,
    encryptString,
    symmetricKeyFromBytes,
    type SymmetricKey,
} from "./crypto";
import {
    CipherType,
    type CardData,
    type Folder,
    type IdentityData,
    type ItemInput,
    type LoginData,
    type RawCard,
    type RawCipher,
    type RawFido2Credential,
    type RawFolder,
    type RawLogin,
    type RawProfile,
    type VaultItem,
} from "./types";
import type { PasskeyRecord } from "./webauthn";

const IDENTITY_FIELDS: (keyof IdentityData)[] = [
    "firstName",
    "middleName",
    "lastName",
    "username",
    "email",
    "phone",
    "company",
    "address1",
    "address2",
    "address3",
    "city",
    "state",
    "postalCode",
    "country",
];

const CARD_FIELDS: (keyof CardData)[] = [
    "cardholderName",
    "brand",
    "number",
    "expMonth",
    "expYear",
    "code",
];

const emptyLogin = (): LoginData => ({
    username: "",
    password: "",
    totp: "",
    uris: [],
});

const emptyCard = (): CardData => ({
    cardholderName: "",
    brand: "",
    number: "",
    expMonth: "",
    expYear: "",
    code: "",
});

const emptyIdentity = (): IdentityData => ({
    firstName: "",
    middleName: "",
    lastName: "",
    username: "",
    email: "",
    phone: "",
    company: "",
    address1: "",
    address2: "",
    address3: "",
    city: "",
    state: "",
    postalCode: "",
    country: "",
});

async function decryptOptional(
    key: SymmetricKey,
    value: string | null | undefined
): Promise<string> {
    if (!value) return "";
    try {
        return await decryptString(key, value);
    } catch {
        return "";
    }
}

async function decryptPasskeys(
    key: SymmetricKey,
    raw: RawFido2Credential[] | null | undefined
): Promise<PasskeyRecord[]> {
    const records: PasskeyRecord[] = [];
    for (const entry of raw ?? []) {
        try {
            if (!entry?.credentialId || !entry.keyValue || !entry.rpId) {
                continue;
            }
            const credentialId = await decryptString(key, entry.credentialId);
            const keyValue = await decryptString(key, entry.keyValue);
            const rpId = await decryptString(key, entry.rpId);
            const counterText = await decryptOptional(key, entry.counter);
            const discoverableText = await decryptOptional(
                key,
                entry.discoverable
            );
            const counter = Number.parseInt(counterText || "0", 10);
            records.push({
                credentialId,
                keyType:
                    (await decryptOptional(key, entry.keyType)) || "public-key",
                keyAlgorithm:
                    (await decryptOptional(key, entry.keyAlgorithm)) || "ECDSA",
                keyCurve:
                    (await decryptOptional(key, entry.keyCurve)) || "P-256",
                keyValue,
                rpId,
                userHandle: await decryptOptional(key, entry.userHandle),
                userName: await decryptOptional(key, entry.userName),
                counter: Number.isFinite(counter) ? counter : 0,
                rpName: await decryptOptional(key, entry.rpName),
                userDisplayName: await decryptOptional(
                    key,
                    entry.userDisplayName
                ),
                discoverable: discoverableText === "true",
                creationDate: entry.creationDate ?? new Date().toISOString(),
            });
        } catch {
            // Skip malformed passkey entries.
        }
    }
    return records;
}

async function encryptPasskeys(
    key: SymmetricKey,
    passkeys: PasskeyRecord[]
): Promise<Record<string, string | null>[]> {
    const result: Record<string, string | null>[] = [];
    const optional = async (value: string): Promise<string | null> =>
        value ? encryptString(key, value) : null;
    for (const passkey of passkeys) {
        result.push({
            credentialId: await encryptString(key, passkey.credentialId),
            keyType: await encryptString(key, passkey.keyType || "public-key"),
            keyAlgorithm: await encryptString(
                key,
                passkey.keyAlgorithm || "ECDSA"
            ),
            keyCurve: await encryptString(key, passkey.keyCurve || "P-256"),
            keyValue: await encryptString(key, passkey.keyValue),
            rpId: await encryptString(key, passkey.rpId),
            userHandle: await optional(passkey.userHandle),
            userName: await optional(passkey.userName),
            counter: await encryptString(key, String(passkey.counter ?? 0)),
            rpName: await optional(passkey.rpName),
            userDisplayName: await optional(passkey.userDisplayName),
            discoverable: await encryptString(
                key,
                passkey.discoverable ? "true" : "false"
            ),
            creationDate: passkey.creationDate || new Date().toISOString(),
        });
    }
    return result;
}

async function decryptOrgKeys(
    userKey: SymmetricKey,
    profile: RawProfile | null | undefined
): Promise<Map<string, SymmetricKey>> {
    const keys = new Map<string, SymmetricKey>();
    const organizations = (profile?.organizations ?? []).filter(
        (org) => org?.id && org.key
    );
    const wrappedPrivateKey =
        profile?.privateKey ??
        profile?.accountKeys?.publicKeyEncryptionKeyPair?.wrappedPrivateKey;
    if (organizations.length === 0 || !wrappedPrivateKey) return keys;
    let privateKeyDer;
    try {
        privateKeyDer = await decryptBytes(userKey, wrappedPrivateKey);
    } catch {
        return keys;
    }
    for (const organization of organizations) {
        try {
            const orgKeyBytes = await decryptRsaOaep(
                privateKeyDer,
                organization.key as string
            );
            keys.set(organization.id, symmetricKeyFromBytes(orgKeyBytes));
        } catch {
            continue;
        }
    }
    return keys;
}

async function containerKeyFor(
    userKey: SymmetricKey,
    raw: RawCipher,
    orgKeys: Map<string, SymmetricKey>
): Promise<SymmetricKey | null> {
    if (!raw.organizationId) return userKey;
    return orgKeys.get(raw.organizationId) ?? null;
}

async function itemKeyFor(
    containerKey: SymmetricKey,
    raw: RawCipher
): Promise<SymmetricKey | null> {
    if (!raw.key) return containerKey;
    try {
        return symmetricKeyFromBytes(await decryptBytes(containerKey, raw.key));
    } catch {
        return null;
    }
}

async function decryptLogin(
    itemKey: SymmetricKey,
    rawLogin: RawLogin | null | undefined
): Promise<{ login: LoginData; passkeys: PasskeyRecord[] }> {
    const login = emptyLogin();
    let passkeys: PasskeyRecord[] = [];
    if (!rawLogin) return { login, passkeys };
    login.username = await decryptOptional(itemKey, rawLogin.username);
    login.password = await decryptOptional(itemKey, rawLogin.password);
    login.totp = await decryptOptional(itemKey, rawLogin.totp);
    const uris = rawLogin.uris ?? [];
    for (const entry of uris) {
        const uri = await decryptOptional(itemKey, entry?.uri);
        if (uri) login.uris.push(uri);
    }
    passkeys = await decryptPasskeys(itemKey, rawLogin.fido2Credentials);
    return { login, passkeys };
}

async function decryptIdentity(
    itemKey: SymmetricKey,
    rawIdentity: Record<string, string | null | undefined> | null | undefined
): Promise<IdentityData> {
    const identity = emptyIdentity();
    if (!rawIdentity) return identity;
    for (const field of IDENTITY_FIELDS) {
        const encrypted = rawIdentity[field];
        if (typeof encrypted === "string" && encrypted) {
            identity[field] = await decryptOptional(itemKey, encrypted);
        }
    }
    return identity;
}

async function decryptCard(
    itemKey: SymmetricKey,
    rawCard: RawCard | null | undefined
): Promise<CardData> {
    const card = emptyCard();
    if (!rawCard) return card;
    for (const field of CARD_FIELDS) {
        const encrypted = rawCard[field];
        if (typeof encrypted === "string" && encrypted) {
            card[field] = await decryptOptional(itemKey, encrypted);
        }
    }
    return card;
}

export async function decryptCipher(
    userKey: SymmetricKey,
    raw: RawCipher,
    orgKeys: Map<string, SymmetricKey> = new Map()
): Promise<VaultItem | null> {
    if (raw.deletedDate) return null;
    const isLogin = raw.type === CipherType.Login;
    const isCard = raw.type === CipherType.Card;
    const isIdentity = raw.type === CipherType.Identity;
    if (!isLogin && !isCard && !isIdentity) return null;

    const containerKey = await containerKeyFor(userKey, raw, orgKeys);
    if (!containerKey) return null;
    const itemKey = await itemKeyFor(containerKey, raw);
    if (!itemKey) return null;

    let name: string;
    try {
        name = await decryptString(itemKey, raw.name);
    } catch {
        return null;
    }
    const notes = await decryptOptional(itemKey, raw.notes);
    let login: LoginData | null = null;
    let card: CardData | null = null;
    let identity: IdentityData | null = null;
    let passkeys: PasskeyRecord[] = [];

    if (isLogin) {
        const decrypted = await decryptLogin(itemKey, raw.login);
        login = decrypted.login;
        passkeys = decrypted.passkeys;
    } else if (isCard) {
        card = await decryptCard(itemKey, raw.card);
    } else {
        identity = await decryptIdentity(itemKey, raw.identity);
    }

    return {
        id: raw.id,
        type: raw.type,
        name: name || "Untitled",
        notes,
        favorite: Boolean(raw.favorite),
        reprompt: typeof raw.reprompt === "number" ? raw.reprompt : 0,
        folderId: raw.folderId ?? null,
        organizationId: raw.organizationId ?? null,
        login,
        card,
        identity,
        passkeys,
    };
}

export async function decryptCiphers(
    userKey: SymmetricKey,
    rawCiphers: RawCipher[] | null | undefined,
    profile?: RawProfile | null
): Promise<VaultItem[]> {
    const orgKeys = await decryptOrgKeys(userKey, profile);
    const result: VaultItem[] = [];
    for (const raw of rawCiphers ?? []) {
        const item = await decryptCipher(userKey, raw, orgKeys).catch(
            () => null
        );
        if (item) result.push(item);
    }
    return result;
}

export async function decryptFolders(
    userKey: SymmetricKey,
    rawFolders: RawFolder[] | null | undefined
): Promise<Folder[]> {
    const folders: Folder[] = [];
    for (const raw of rawFolders ?? []) {
        const name = await decryptOptional(userKey, raw.name);
        if (name) folders.push({ id: raw.id, name });
    }
    return folders.sort((a, b) => a.name.localeCompare(b.name));
}

async function encryptField(key: SymmetricKey, value: string): Promise<string> {
    return encryptString(key, value);
}

function mergeLogin(
    existing: LoginData,
    patch: Partial<LoginData> | undefined
): LoginData {
    return {
        username: patch?.username ?? existing.username,
        password: patch?.password ?? existing.password,
        totp: patch?.totp ?? existing.totp,
        uris: patch?.uris ?? existing.uris,
    };
}

function mergeCard(
    existing: CardData,
    patch: Partial<CardData> | undefined
): CardData {
    const merged: CardData = { ...existing };
    if (!patch) return merged;
    for (const field of CARD_FIELDS) {
        const value = patch[field];
        if (value !== undefined) merged[field] = value;
    }
    return merged;
}

function mergeIdentity(
    existing: IdentityData,
    patch: Partial<IdentityData> | undefined
): IdentityData {
    const merged: IdentityData = { ...existing };
    if (!patch) return merged;
    for (const field of IDENTITY_FIELDS) {
        const value = patch[field];
        if (value !== undefined) merged[field] = value;
    }
    return merged;
}

export function mergeItemInput(
    existing: VaultItem,
    input: ItemInput
): ItemInput {
    const sameType = existing.type === input.type;
    return {
        ...input,
        notes: input.notes ?? existing.notes,
        favorite: input.favorite ?? existing.favorite,
        reprompt: input.reprompt ?? existing.reprompt,
        folderId:
            input.folderId === undefined ? existing.folderId : input.folderId,
        login:
            sameType && input.type === CipherType.Login
                ? mergeLogin(existing.login ?? emptyLogin(), input.login)
                : input.login,
        card:
            sameType && input.type === CipherType.Card
                ? mergeCard(existing.card ?? emptyCard(), input.card)
                : input.card,
        identity:
            sameType && input.type === CipherType.Identity
                ? mergeIdentity(
                      existing.identity ?? emptyIdentity(),
                      input.identity
                  )
                : input.identity,
        passkeys: input.passkeys ?? existing.passkeys,
    };
}

export async function encryptItemInput(
    userKey: SymmetricKey,
    input: ItemInput,
    encryptedFor?: string
): Promise<Record<string, unknown>> {
    const payload: Record<string, unknown> = {
        type: input.type,
        name: await encryptString(userKey, input.name),
        notes: input.notes ? await encryptString(userKey, input.notes) : null,
        favorite: Boolean(input.favorite),
        folderId: input.folderId ?? null,
        reprompt: input.reprompt ?? 0,
        encryptedFor,
    };

    if (input.type === CipherType.Login) {
        const login = input.login ?? {};
        const uris = (login.uris ?? [])
            .map((uri) => uri.trim())
            .filter(Boolean);
        const encryptedUris: { uri: string }[] = [];
        for (const uri of uris) {
            encryptedUris.push({ uri: await encryptField(userKey, uri) });
        }
        const loginPayload: Record<string, unknown> = {
            username: login.username
                ? await encryptField(userKey, login.username)
                : null,
            password: login.password
                ? await encryptField(userKey, login.password)
                : null,
            totp: login.totp ? await encryptField(userKey, login.totp) : null,
            uris: encryptedUris,
        };
        if (input.passkeys !== undefined) {
            loginPayload.fido2Credentials = await encryptPasskeys(
                userKey,
                input.passkeys
            );
        }
        payload.login = loginPayload;
    } else if (input.type === CipherType.Card) {
        const card = input.card ?? {};
        const encrypted: Record<string, string | null> = {};
        for (const field of CARD_FIELDS) {
            const value = card[field];
            encrypted[field] = value
                ? await encryptField(userKey, value)
                : null;
        }
        payload.card = encrypted;
    } else if (input.type === CipherType.Identity) {
        const identity = input.identity ?? {};
        const encrypted: Record<string, string | null> = {};
        for (const field of IDENTITY_FIELDS) {
            const value = identity[field];
            encrypted[field] = value
                ? await encryptField(userKey, value)
                : null;
        }
        payload.identity = encrypted;
    }
    return payload;
}
