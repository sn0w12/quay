export type Bytes = Uint8Array<ArrayBuffer>;

export const KdfType = {
    Pbkdf2Sha256: 0,
    Argon2id: 1,
} as const;

export const EncryptionType = {
    AesCbc256: 0,
    AesCbc128HmacSha256: 1,
    AesCbc256HmacSha256: 2,
} as const;

export interface KdfConfig {
    kdf: number;
    iterations: number;
    memory?: number | null;
    parallelism?: number | null;
}

export interface SymmetricKey {
    encKey: Bytes;
    macKey: Bytes | null;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function utf8ToBytes(value: string): Bytes {
    return encoder.encode(value);
}

export function bytesToUtf8(value: Bytes): string {
    return decoder.decode(value);
}

export function bytesToB64(value: Bytes): string {
    let binary = "";
    for (let i = 0; i < value.length; i++) {
        binary += String.fromCharCode(value[i]);
    }
    return btoa(binary);
}

export function b64ToBytes(value: string): Bytes {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

export function randomBytes(length: number): Bytes {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return bytes;
}

export function bytesEqual(a: Bytes, b: Bytes): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a[i] ^ b[i];
    }
    return diff === 0;
}

function concatBytes(...parts: Bytes[]): Bytes {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
        result.set(part, offset);
        offset += part.length;
    }
    return result;
}

async function pbkdf2(
    password: Bytes,
    salt: Bytes,
    iterations: number
): Promise<Bytes> {
    const key = await crypto.subtle.importKey(
        "raw",
        password,
        "PBKDF2",
        false,
        ["deriveBits"]
    );
    const bits = await crypto.subtle.deriveBits(
        { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
        key,
        256
    );
    return new Uint8Array(bits);
}

async function hmacSha256(key: Bytes, data: Bytes): Promise<Bytes> {
    const cryptoKey = await crypto.subtle.importKey(
        "raw",
        key,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    );
    return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, data));
}

export async function hkdfExpand(
    prk: Bytes,
    info: string,
    outputBytes: number
): Promise<Bytes> {
    const infoBytes = utf8ToBytes(info);
    const hashLength = 32;
    const output = new Uint8Array(outputBytes);
    const cryptoKey = await crypto.subtle.importKey(
        "raw",
        prk,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    );
    let block = new Uint8Array(0);
    for (
        let round = 1, offset = 0;
        offset < outputBytes;
        round++, offset += hashLength
    ) {
        const input = concatBytes(block, infoBytes, new Uint8Array([round]));
        block = new Uint8Array(
            await crypto.subtle.sign("HMAC", cryptoKey, input)
        );
        output.set(
            block.subarray(0, Math.min(hashLength, outputBytes - offset)),
            offset
        );
    }
    return output;
}

export async function deriveMasterKey(
    password: string,
    email: string,
    kdf: KdfConfig
): Promise<Bytes> {
    const salt = utf8ToBytes(email.trim().toLowerCase());
    const passwordBytes = utf8ToBytes(password);
    if (kdf.kdf === KdfType.Pbkdf2Sha256) {
        if (
            !Number.isInteger(kdf.iterations) ||
            kdf.iterations < 100_000 ||
            kdf.iterations > 10_000_000
        ) {
            throw new Error("Unsupported PBKDF2 iteration count");
        }
        return pbkdf2(passwordBytes, salt, kdf.iterations);
    }
    if (kdf.kdf === KdfType.Argon2id) {
        const memory = kdf.memory ?? 64;
        const parallelism = kdf.parallelism ?? 4;
        if (
            !Number.isInteger(kdf.iterations) ||
            kdf.iterations < 2 ||
            kdf.iterations > 100
        ) {
            throw new Error("Unsupported Argon2 iteration count");
        }
        if (
            !Number.isInteger(memory) ||
            memory < 16 ||
            memory > 1024
        ) {
            throw new Error("Unsupported Argon2 memory size");
        }
        if (
            !Number.isInteger(parallelism) ||
            parallelism < 1 ||
            parallelism > 16
        ) {
            throw new Error("Unsupported Argon2 parallelism");
        }
        const { argon2id } = await import("hash-wasm/dist/argon2.umd.min.js");
        const hash = await argon2id({
            password: passwordBytes,
            salt,
            parallelism,
            iterations: kdf.iterations,
            memorySize: memory * 1024,
            hashLength: 32,
            outputType: "binary",
        });
        return typeof hash === "string"
            ? new TextEncoder().encode(hash)
            : (new Uint8Array(hash) as Bytes);
    }
    throw new Error(`Unsupported KDF type: ${kdf.kdf}`);
}

export async function hashMasterPassword(
    masterKey: Bytes,
    password: string
): Promise<string> {
    const hash = await pbkdf2(masterKey, utf8ToBytes(password), 1);
    return bytesToB64(hash);
}

export async function stretchMasterKey(
    masterKey: Bytes
): Promise<SymmetricKey> {
    const [encKey, macKey] = await Promise.all([
        hkdfExpand(masterKey, "enc", 32),
        hkdfExpand(masterKey, "mac", 32),
    ]);
    return { encKey, macKey };
}

export function symmetricKeyFromBytes(bytes: Bytes): SymmetricKey {
    if (bytes.length === 32) {
        return { encKey: bytes, macKey: null };
    }
    if (bytes.length === 64) {
        return { encKey: bytes.subarray(0, 32), macKey: bytes.subarray(32) };
    }
    throw new Error(`Unexpected key length: ${bytes.length}`);
}

export interface ParsedEncString {
    type: number;
    iv: Bytes;
    data: Bytes;
    mac: Bytes | null;
}

export function parseEncString(encString: string): ParsedEncString {
    const dot = encString.indexOf(".");
    if (dot <= 0) {
        throw new Error("Malformed encrypted string");
    }
    const type = Number(encString.slice(0, dot));
    const parts = encString.slice(dot + 1).split("|");
    if (parts.length < 2 || parts.length > 3) {
        throw new Error("Malformed encrypted string");
    }
    return {
        type,
        iv: b64ToBytes(parts[0]),
        data: b64ToBytes(parts[1]),
        mac: parts.length === 3 ? b64ToBytes(parts[2]) : null,
    };
}

function encryptionParts(
    key: SymmetricKey,
    type: number
): { encKey: Bytes; macKey: Bytes | null } {
    if (type === EncryptionType.AesCbc256HmacSha256) {
        if (!key.macKey) throw new Error("A MAC key is required for this item");
        return { encKey: key.encKey, macKey: key.macKey };
    }
    if (type === EncryptionType.AesCbc128HmacSha256) {
        if (key.macKey) {
            return { encKey: key.encKey.subarray(0, 16), macKey: key.macKey };
        }
        if (key.encKey.length === 32) {
            return {
                encKey: key.encKey.subarray(0, 16),
                macKey: key.encKey.subarray(16),
            };
        }
        throw new Error("Unsupported key for AES-128");
    }
    if (type === EncryptionType.AesCbc256) {
        return { encKey: key.encKey.subarray(0, 32), macKey: null };
    }
    throw new Error(`Unsupported encryption type: ${type}`);
}

export async function decryptBytes(
    key: SymmetricKey,
    encString: string
): Promise<Bytes> {
    const parsed = parseEncString(encString);
    const { encKey, macKey } = encryptionParts(key, parsed.type);
    if (
        parsed.type === EncryptionType.AesCbc256HmacSha256 ||
        parsed.type === EncryptionType.AesCbc128HmacSha256
    ) {
        if (!parsed.mac || !macKey) throw new Error("Missing MAC");
        const expected = await hmacSha256(
            macKey,
            concatBytes(parsed.iv, parsed.data)
        );
        if (!bytesEqual(expected, parsed.mac)) {
            throw new Error("MAC check failed");
        }
    }
    const cryptoKey = await crypto.subtle.importKey(
        "raw",
        encKey,
        { name: "AES-CBC" },
        false,
        ["decrypt"]
    );
    const plain = await crypto.subtle.decrypt(
        { name: "AES-CBC", iv: parsed.iv },
        cryptoKey,
        parsed.data
    );
    return new Uint8Array(plain);
}

export async function decryptString(
    key: SymmetricKey,
    encString: string
): Promise<string> {
    return bytesToUtf8(await decryptBytes(key, encString));
}

export async function encryptBytes(
    key: SymmetricKey,
    plaintext: Bytes
): Promise<string> {
    if (!key.macKey) throw new Error("A MAC key is required for encryption");
    const iv = randomBytes(16);
    const cryptoKey = await crypto.subtle.importKey(
        "raw",
        key.encKey,
        { name: "AES-CBC" },
        false,
        ["encrypt"]
    );
    const ciphertext = new Uint8Array(
        await crypto.subtle.encrypt(
            { name: "AES-CBC", iv },
            cryptoKey,
            plaintext
        )
    );
    const mac = await hmacSha256(key.macKey, concatBytes(iv, ciphertext));
    return `2.${bytesToB64(iv)}|${bytesToB64(ciphertext)}|${bytesToB64(mac)}`;
}

export async function encryptString(
    key: SymmetricKey,
    plaintext: string
): Promise<string> {
    return encryptBytes(key, utf8ToBytes(plaintext));
}

export async function decryptRsaOaep(
    privateKeyDer: Bytes,
    encString: string
): Promise<Bytes> {
    const dot = encString.indexOf(".");
    if (dot <= 0) throw new Error("Malformed encrypted string");
    const type = Number(encString.slice(0, dot));
    if (type !== 4 && type !== 6) {
        throw new Error(`Unsupported RSA encryption type: ${type}`);
    }
    const ciphertext = b64ToBytes(encString.slice(dot + 1));
    const cryptoKey = await crypto.subtle.importKey(
        "pkcs8",
        privateKeyDer,
        { name: "RSA-OAEP", hash: type === 4 ? "SHA-1" : "SHA-256" },
        false,
        ["decrypt"]
    );
    const plain = await crypto.subtle.decrypt(
        { name: "RSA-OAEP" },
        cryptoKey,
        ciphertext
    );
    return new Uint8Array(plain);
}
