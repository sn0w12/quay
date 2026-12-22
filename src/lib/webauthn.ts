import { getDomain } from "tldts";

export interface PasskeyRecord {
    credentialId: string;
    keyType: string;
    keyAlgorithm: string;
    keyCurve: string;
    keyValue: string;
    rpId: string;
    userHandle: string;
    userName: string;
    counter: number;
    rpName: string;
    userDisplayName: string;
    discoverable: boolean;
    creationDate: string;
}

export interface SerializedPublicKeyCredentialCreationOptions {
    rp?: { id?: string; name?: string };
    user?: { id?: string; name?: string; displayName?: string };
    challenge?: string;
    pubKeyCredParams?: { type?: string; alg?: number }[];
    excludeCredentials?: {
        id?: string;
        type?: string;
        transports?: string[];
    }[];
    authenticatorSelection?: {
        residentKey?: string;
        requireResidentKey?: boolean;
        userVerification?: string;
    };
    timeout?: number;
}

export interface SerializedPublicKeyCredentialRequestOptions {
    rpId?: string;
    challenge?: string;
    allowCredentials?: {
        id?: string;
        type?: string;
        transports?: string[];
    }[];
    userVerification?: string;
    timeout?: number;
    mediation?: string;
}

export interface PasskeyCreationResult {
    credentialId: string;
    clientDataJSON: string;
    attestationObject: string;
    authenticatorData: string;
    publicKey: string;
    publicKeyAlgorithm: number;
    transports: string[];
}

export interface PasskeyAssertionResult {
    credentialId: string;
    clientDataJSON: string;
    authenticatorData: string;
    signature: string;
    userHandle: string | null;
}

const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const AAGUID = Uint8Array.from([
    0xd5, 0x48, 0x82, 0x6e, 0x79, 0xb4, 0xdb, 0x40, 0xa3, 0xd8, 0x11, 0x11,
    0x6f, 0x7e, 0x83, 0x49,
]);

export function bytesToB64Url(bytes: Uint8Array): string {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary)
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
}

export function b64UrlToBytes(value: string): Uint8Array {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

export function decodeB64Data(value: string): Uint8Array {
    return b64UrlToBytes(value.replace(/\s+/g, ""));
}

export function bytesToB64(bytes: Uint8Array): string {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

export function b64ToBytes(value: string): Uint8Array {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

export function credentialIdBytes(credentialId: string): Uint8Array {
    const value = credentialId.startsWith("b64.")
        ? credentialId.slice(4)
        : credentialId;
    if (UUID_RE.test(value)) {
        const hex = value.replace(/-/g, "");
        const bytes = new Uint8Array(16);
        for (let i = 0; i < 16; i++) {
            bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
        }
        return bytes;
    }
    try {
        return decodeB64Data(value);
    } catch {
        return new TextEncoder().encode(value);
    }
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
    const digest = await crypto.subtle.digest("SHA-256", data as BufferSource);
    return new Uint8Array(digest);
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
        result.set(part, offset);
        offset += part.length;
    }
    return result;
}

export function clientDataJson(
    type: "webauthn.create" | "webauthn.get",
    challenge: string,
    origin: string
): Uint8Array {
    return new TextEncoder().encode(
        JSON.stringify({ type, challenge, origin, crossOrigin: false })
    );
}

export interface AuthDataOptions {
    rpId: string;
    flags: {
        userPresent: boolean;
        userVerified: boolean;
        backupEligible?: boolean;
        backupState?: boolean;
    };
    counter?: number;
    attested?: {
        credentialId: string;
        coseKey: Uint8Array;
    };
}

export async function buildAuthData(
    options: AuthDataOptions
): Promise<Uint8Array> {
    const rpIdHash = await sha256(new TextEncoder().encode(options.rpId));
    let flags = 0;
    if (options.flags.userPresent) flags |= 0x01;
    if (options.flags.userVerified) flags |= 0x04;
    if (options.flags.backupEligible !== false) flags |= 0x08;
    if (options.flags.backupState !== false) flags |= 0x10;
    if (options.attested) flags |= 0x40;
    const counter = options.counter ?? 0;
    const counterBytes = Uint8Array.from([
        (counter >>> 24) & 0xff,
        (counter >>> 16) & 0xff,
        (counter >>> 8) & 0xff,
        counter & 0xff,
    ]);
    const base = concatBytes(rpIdHash, Uint8Array.from([flags]), counterBytes);
    if (!options.attested) return base;
    const rawId = credentialIdBytes(options.attested.credentialId);
    const lengthBytes = Uint8Array.from([
        (rawId.length >>> 8) & 0xff,
        rawId.length & 0xff,
    ]);
    return concatBytes(
        base,
        AAGUID,
        lengthBytes,
        rawId,
        options.attested.coseKey
    );
}

export interface PasskeyAlgorithm {
    alg: number;
    keyAlgorithm: string;
    keyCurve: string;
}

export const PASSKEY_ALGORITHMS: Record<number, PasskeyAlgorithm> = {
    [-7]: { alg: -7, keyAlgorithm: "ECDSA", keyCurve: "P-256" },
    [-8]: { alg: -8, keyAlgorithm: "EdDSA", keyCurve: "Ed25519" },
    [-257]: { alg: -257, keyAlgorithm: "RSASSA-PKCS1-v1_5", keyCurve: "" },
};

export function selectPasskeyAlgorithm(
    params?: { type?: string; alg?: number }[]
): PasskeyAlgorithm | null {
    if (!params || params.length === 0) return PASSKEY_ALGORITHMS[-7];
    for (const param of params) {
        if (
            param &&
            param.type === "public-key" &&
            typeof param.alg === "number" &&
            param.alg in PASSKEY_ALGORITHMS
        ) {
            return PASSKEY_ALGORITHMS[param.alg];
        }
    }
    return null;
}

export function algorithmFromRecord(
    keyAlgorithm: string,
    keyCurve: string
): PasskeyAlgorithm {
    if (keyAlgorithm === "EdDSA" || keyCurve === "Ed25519") {
        return PASSKEY_ALGORITHMS[-8];
    }
    if (/^RS/i.test(keyAlgorithm)) return PASSKEY_ALGORITHMS[-257];
    return PASSKEY_ALGORITHMS[-7];
}

function cborByteString(bytes: Uint8Array): Uint8Array {
    return concatBytes(cborHead(2, bytes.length), bytes);
}

export function coseKeyEs256(x: Uint8Array, y: Uint8Array): Uint8Array {
    return concatBytes(
        Uint8Array.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
        cborByteString(x),
        Uint8Array.from([0x22]),
        cborByteString(y)
    );
}

export function coseKeyEd25519(x: Uint8Array): Uint8Array {
    return concatBytes(
        Uint8Array.from([0xa4, 0x01, 0x01, 0x03, 0x27, 0x20, 0x06, 0x21]),
        cborByteString(x)
    );
}

export function coseKeyRs256(n: Uint8Array, e: Uint8Array): Uint8Array {
    return concatBytes(
        Uint8Array.from([0xa4, 0x01, 0x03, 0x03, 0x39, 0x01, 0x00, 0x20]),
        cborByteString(n),
        Uint8Array.from([0x21]),
        cborByteString(e)
    );
}

function cborHead(major: number, value: number): Uint8Array {
    const m = major << 5;
    if (value < 24) return Uint8Array.from([m | value]);
    if (value < 0x100) return Uint8Array.from([m | 24, value]);
    if (value < 0x10000)
        return Uint8Array.from([m | 25, (value >>> 8) & 0xff, value & 0xff]);
    return Uint8Array.from([
        m | 26,
        (value >>> 24) & 0xff,
        (value >>> 16) & 0xff,
        (value >>> 8) & 0xff,
        value & 0xff,
    ]);
}

type CborValue =
    | string
    | Uint8Array
    | number
    | CborValue[]
    | { [key: string]: CborValue };

export function encodeCbor(value: CborValue): Uint8Array {
    if (typeof value === "string") {
        const bytes = new TextEncoder().encode(value);
        return concatBytes(cborHead(3, bytes.length), bytes);
    }
    if (value instanceof Uint8Array) {
        return concatBytes(cborHead(2, value.length), value);
    }
    if (typeof value === "number") {
        return cborHead(0, value);
    }
    if (Array.isArray(value)) {
        return concatBytes(cborHead(4, value.length), ...value.map(encodeCbor));
    }
    const entries = Object.entries(value);
    return concatBytes(
        cborHead(5, entries.length),
        ...entries.flatMap(([key, item]) => [encodeCbor(key), encodeCbor(item)])
    );
}

export function buildAttestationObject(authData: Uint8Array): Uint8Array {
    return encodeCbor({ fmt: "none", attStmt: {}, authData });
}

export function p1363ToDer(signature: Uint8Array): Uint8Array {
    const trim = (bytes: Uint8Array): Uint8Array => {
        let start = 0;
        while (start < bytes.length - 1 && bytes[start] === 0) start++;
        let result = bytes.slice(start);
        if (result[0] & 0x80) {
            const padded = new Uint8Array(result.length + 1);
            padded.set(result, 1);
            result = padded;
        }
        return result;
    };
    const half = signature.length / 2;
    const r = trim(signature.slice(0, half));
    const s = trim(signature.slice(half));
    return concatBytes(
        Uint8Array.from([0x30, 4 + r.length + s.length, 0x02, r.length]),
        r,
        Uint8Array.from([0x02, s.length]),
        s
    );
}

export function isValidRpId(rpId: string, origin: string): boolean {
    let parsed: URL;
    try {
        parsed = new URL(origin);
    } catch {
        return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    const rp = rpId.toLowerCase();
    if (
        parsed.protocol !== "https:" &&
        !(
            parsed.protocol === "http:" &&
            (hostname === "localhost" ||
                hostname === "127.0.0.1" ||
                hostname === "[::1]")
        )
    ) {
        return false;
    }
    if (hostname === "localhost") return rp === "localhost";
    if (/^[0-9.]+$/.test(hostname) || hostname.startsWith("[")) {
        return hostname === rp;
    }
    if (
        !rp ||
        rp === "localhost" ||
        rp.includes("/") ||
        rp.includes(":") ||
        rp.startsWith(".") ||
        rp.endsWith(".")
    ) {
        return false;
    }
    if (hostname !== rp && !hostname.endsWith(`.${rp}`)) return false;
    const domain = getDomain(rp, { allowPrivateDomains: true });
    return Boolean(domain) && domain === rp;
}
