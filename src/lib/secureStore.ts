const DB_NAME = "vw-secure-store";
const STORE_NAME = "keys";
const DEVICE_KEY_ID = "device-key";

export interface EncryptedEnvelope {
    v: 1;
    iv: string;
    data: string;
}

let deviceKeyPromise: Promise<CryptoKey> | null = null;

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
            reject(request.error ?? new Error("Storage request failed"));
    });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () =>
            reject(transaction.error ?? new Error("Storage transaction failed"));
        transaction.onabort = () =>
            reject(transaction.error ?? new Error("Storage transaction aborted"));
    });
}

function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === "undefined") {
            reject(new Error("IndexedDB is unavailable"));
            return;
        }
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
            reject(request.error ?? new Error("Could not open storage"));
    });
}

function isDeviceKey(value: unknown): value is CryptoKey {
    if (!value || typeof value !== "object") return false;
    const key = value as CryptoKey;
    return (
        key.type === "secret" &&
        key.algorithm?.name === "AES-GCM" &&
        Array.isArray(key.usages) &&
        key.usages.includes("encrypt") &&
        key.usages.includes("decrypt")
    );
}

async function loadOrCreateDeviceKey(): Promise<CryptoKey> {
    const db = await openDatabase();
    try {
        const read = db
            .transaction(STORE_NAME, "readonly")
            .objectStore(STORE_NAME)
            .get(DEVICE_KEY_ID);
        const existing = await requestResult(read);
        if (isDeviceKey(existing)) return existing;
        const generated = await crypto.subtle.generateKey(
            { name: "AES-GCM", length: 256 },
            false,
            ["encrypt", "decrypt"]
        );
        const key = generated as CryptoKey;
        const write = db.transaction(STORE_NAME, "readwrite");
        write.objectStore(STORE_NAME).put(key, DEVICE_KEY_ID);
        await transactionDone(write);
        return key;
    } finally {
        db.close();
    }
}

function getDeviceKey(): Promise<CryptoKey> {
    if (!deviceKeyPromise) {
        deviceKeyPromise = loadOrCreateDeviceKey().catch((error) => {
            deviceKeyPromise = null;
            throw error;
        });
    }
    return deviceKeyPromise;
}

function bytesToBase64(bytes: Uint8Array): string {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

export function isEncryptedEnvelope(
    value: unknown
): value is EncryptedEnvelope {
    if (!value || typeof value !== "object") return false;
    const record = value as Record<string, unknown>;
    return (
        record.v === 1 &&
        typeof record.iv === "string" &&
        typeof record.data === "string"
    );
}

export async function encryptJson(
    value: unknown
): Promise<EncryptedEnvelope | null> {
    try {
        const key = await getDeviceKey();
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const plaintext = new TextEncoder().encode(JSON.stringify(value));
        const ciphertext = await crypto.subtle.encrypt(
            { name: "AES-GCM", iv },
            key,
            plaintext
        );
        return {
            v: 1,
            iv: bytesToBase64(iv),
            data: bytesToBase64(new Uint8Array(ciphertext)),
        };
    } catch {
        return null;
    }
}

export async function decryptJson<T>(value: unknown): Promise<T | null> {
    if (!isEncryptedEnvelope(value)) return null;
    try {
        const key = await getDeviceKey();
        const iv = base64ToBytes(value.iv);
        if (iv.length !== 12) return null;
        const ciphertext = base64ToBytes(value.data);
        const plaintext = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv },
            key,
            ciphertext
        );
        return JSON.parse(new TextDecoder().decode(plaintext)) as T;
    } catch {
        return null;
    }
}
