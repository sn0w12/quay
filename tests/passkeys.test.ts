import { describe, expect, it } from "vitest";

import { decryptCiphers, encryptItemInput } from "@/lib/ciphers";
import {
    decryptString,
    encryptString,
    randomBytes,
    symmetricKeyFromBytes,
} from "@/lib/crypto";
import type { RawCipher, RawFido2Credential } from "@/lib/types";
import {
    algorithmFromRecord,
    buildAttestationObject,
    buildAuthData,
    bytesEqual,
    bytesToB64,
    bytesToB64Url,
    b64UrlToBytes,
    clientDataJson,
    coseKeyEd25519,
    coseKeyEs256,
    coseKeyRs256,
    credentialIdBytes,
    decodeB64Data,
    encodeCbor,
    isValidRpId,
    p1363ToDer,
    selectPasskeyAlgorithm,
} from "@/lib/webauthn";

function decodeCborAt(
    bytes: Uint8Array,
    start = 0
): { value: unknown; offset: number } {
    const initial = bytes[start];
    const major = initial >> 5;
    const additional = initial & 0x1f;
    const head = (): { length: number; extra: number } => {
        if (additional < 24) return { length: additional, extra: 0 };
        if (additional === 24) {
            return { length: bytes[start + 1], extra: 1 };
        }
        if (additional === 25) {
            return {
                length: (bytes[start + 1] << 8) | bytes[start + 2],
                extra: 2,
            };
        }
        throw new Error(`Unsupported CBOR length ${additional}`);
    };
    if (major === 0 || major === 1) {
        const { length, extra } = head();
        return {
            value: major === 0 ? length : -1 - length,
            offset: start + 1 + extra,
        };
    }
    if (major === 2 || major === 3) {
        const { length, extra } = head();
        const begin = start + 1 + extra;
        const chunk = bytes.slice(begin, begin + length);
        return {
            value: major === 2 ? chunk : new TextDecoder().decode(chunk),
            offset: begin + length,
        };
    }
    if (major === 4 || major === 5) {
        const { length, extra } = head();
        let offset = start + 1 + extra;
        if (major === 4) {
            const items: unknown[] = [];
            for (let index = 0; index < length; index++) {
                const next = decodeCborAt(bytes, offset);
                items.push(next.value);
                offset = next.offset;
            }
            return { value: items, offset };
        }
        const map = new Map<unknown, unknown>();
        for (let index = 0; index < length; index++) {
            const key = decodeCborAt(bytes, offset);
            const value = decodeCborAt(bytes, key.offset);
            map.set(key.value, value.value);
            offset = value.offset;
        }
        return { value: map, offset };
    }
    if (major === 7 && additional === 22) {
        return { value: null, offset: start + 1 };
    }
    throw new Error(`Unsupported CBOR major ${major}`);
}

function parseCoseKey(authData: Uint8Array): Map<unknown, unknown> {
    const decoded = decodeCborAt(authData, 71);
    expect(decoded.offset).toBe(authData.length);
    return decoded.value as Map<unknown, unknown>;
}

describe("WebAuthn helpers", () => {
    const x = new Uint8Array(32).fill(0xaa);
    const y = new Uint8Array(32).fill(0xbb);
    const exponent = Uint8Array.from([1, 0, 1]);

    it("encodes CBOR attestation objects", () => {
        const authData = Uint8Array.from([1, 2, 3]);
        const encoded = buildAttestationObject(authData);
        expect(Array.from(encoded.slice(0, 3))).toEqual([0xa3, 0x63, 0x66]);
        expect(encoded[encoded.length - 4]).toBe(0x43);
        expect(Array.from(encoded.slice(-3))).toEqual([1, 2, 3]);
        expect(() =>
            encodeCbor({ fmt: "none", attStmt: {}, authData })
        ).not.toThrow();

        const decoded = decodeCborAt(encoded);
        expect(decoded.offset).toBe(encoded.length);
        const map = decoded.value as Map<string, unknown>;
        expect(map.size).toBe(3);
        expect(map.get("fmt")).toBe("none");
        expect(map.get("attStmt")).toEqual(new Map());
        expect(bytesEqual(map.get("authData") as Uint8Array, authData)).toBe(
            true
        );
    });

    it("builds registration and assertion auth data", async () => {
        const credentialId = "00000000-0000-4000-8000-00000000000f";
        const coseKey = coseKeyEs256(x, y);
        expect(coseKey).toHaveLength(77);
        expect(Array.from(coseKey.slice(0, 10))).toEqual([
            0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20,
        ]);
        expect(bytesEqual(coseKey.slice(10, 42), x)).toBe(true);
        expect(Array.from(coseKey.slice(42, 46))).toEqual([
            0x22, 0x58, 0x20, 0xbb,
        ]);

        const authData = await buildAuthData({
            rpId: "example.com",
            flags: { userPresent: true, userVerified: true },
            counter: 0,
            attested: { credentialId, coseKey },
        });
        expect(authData).toHaveLength(32 + 1 + 4 + 16 + 2 + 16 + 77);
        expect(authData[32]).toBe(0x5d);
        expect(Array.from(authData.slice(37, 53))).toEqual([
            0xd5, 0x48, 0x82, 0x6e, 0x79, 0xb4, 0xdb, 0x40, 0xa3, 0xd8, 0x11,
            0x11, 0x6f, 0x7e, 0x83, 0x49,
        ]);
        expect(authData[53]).toBe(0);
        expect(authData[54]).toBe(16);
        expect(authData[70]).toBe(0x0f);
        expect(bytesEqual(authData.slice(71, 148), coseKey)).toBe(true);

        const assertion = await buildAuthData({
            rpId: "example.com",
            flags: { userPresent: true, userVerified: true },
            counter: 5,
        });
        expect(assertion).toHaveLength(37);
        expect(assertion[32]).toBe(0x1d);
        expect(Array.from(assertion.slice(33))).toEqual([0, 0, 0, 5]);
    });

    it("encodes Ed25519 and RS256 COSE public keys", async () => {
        const ed = coseKeyEd25519(x);
        expect(Array.from(ed.slice(0, 12))).toEqual([
            0xa4, 0x01, 0x01, 0x03, 0x27, 0x20, 0x06, 0x21, 0x58, 0x20, 0xaa,
            0xaa,
        ]);
        expect(ed).toHaveLength(42);

        const rsa = coseKeyRs256(x, exponent);
        expect(Array.from(rsa.slice(0, 10))).toEqual([
            0xa4, 0x01, 0x03, 0x03, 0x39, 0x01, 0x00, 0x20, 0x58, 0x20,
        ]);
        expect(rsa).toHaveLength(8 + 34 + 1 + 4);
        expect(Array.from(rsa.slice(42))).toEqual([
            0x21, 0x43, 0x01, 0x00, 0x01,
        ]);

        const credentialId = "00000000-0000-4000-8000-00000000000f";
        for (const [coseKey, expected] of [
            [coseKeyEs256(x, y), { 1: 2, 3: -7, [-1]: 1, [-2]: x, [-3]: y }],
            [coseKeyEd25519(x), { 1: 1, 3: -8, [-1]: 6, [-2]: x }],
            [
                coseKeyRs256(x, exponent),
                { 1: 3, 3: -257, [-1]: x, [-2]: exponent },
            ],
        ] as const) {
            const authData = await buildAuthData({
                rpId: "example.com",
                flags: { userPresent: true, userVerified: true },
                attested: { credentialId, coseKey },
            });
            const map = parseCoseKey(authData);
            expect(Array.from(map.keys())).toEqual(
                Object.keys(expected).map(Number)
            );
            for (const [key, value] of Object.entries(expected)) {
                const actual = map.get(Number(key));
                if (value instanceof Uint8Array) {
                    expect(bytesEqual(actual as Uint8Array, value)).toBe(true);
                } else {
                    expect(actual).toBe(value);
                }
            }
        }
    });

    it("selects requested passkey algorithms", () => {
        expect(selectPasskeyAlgorithm(undefined)).toMatchObject({
            alg: -7,
            keyAlgorithm: "ECDSA",
            keyCurve: "P-256",
        });
        expect(selectPasskeyAlgorithm([])).toMatchObject({ alg: -7 });
        expect(
            selectPasskeyAlgorithm([{ type: "public-key", alg: -8 }])
        ).toMatchObject({
            alg: -8,
            keyAlgorithm: "EdDSA",
            keyCurve: "Ed25519",
        });
        expect(
            selectPasskeyAlgorithm([
                { type: "public-key", alg: -257 },
                { type: "public-key", alg: -7 },
            ])
        ).toMatchObject({ alg: -257, keyAlgorithm: "RSASSA-PKCS1-v1_5" });
        expect(
            selectPasskeyAlgorithm([{ type: "public-key", alg: -999 }])
        ).toBeNull();
        expect(algorithmFromRecord("EdDSA", "Ed25519").alg).toBe(-8);
        expect(algorithmFromRecord("RSASSA-PKCS1-v1_5", "").alg).toBe(-257);
        expect(algorithmFromRecord("ECDSA", "P-256").alg).toBe(-7);
        expect(algorithmFromRecord("", "").alg).toBe(-7);
    });

    it("converts raw ECDSA signatures to DER", () => {
        const raw = new Uint8Array(64);
        raw.fill(0x01, 0, 32);
        raw.fill(0x02, 32);
        raw[32] = 0x00;
        const der = p1363ToDer(raw);
        expect(Array.from(der.slice(0, 5))).toEqual([
            0x30, 0x43, 0x02, 0x20, 0x01,
        ]);
        expect(der[36]).toBe(0x02);
        expect(der[37]).toBe(0x1f);
        expect(der).toHaveLength(69);
    });

    it("decodes Bitwarden base64url key material and prefixed credential IDs", () => {
        const raw = Uint8Array.from([0xfb, 0xff, 0x01, 0x02]);
        const standard = bytesToB64(raw);
        const url = bytesToB64Url(raw);
        expect(url).not.toContain("+");
        expect(url).not.toContain("/");
        expect(url).not.toContain("=");
        expect(Array.from(decodeB64Data(standard))).toEqual(Array.from(raw));
        expect(Array.from(decodeB64Data(url))).toEqual(Array.from(raw));
        expect(Array.from(decodeB64Data(`\n${url}\r\n`))).toEqual(
            Array.from(raw)
        );
        expect(Array.from(credentialIdBytes(`b64.${url}`))).toEqual(
            Array.from(raw)
        );
        expect(Array.from(credentialIdBytes(standard))).toEqual(
            Array.from(raw)
        );
    });

    it("parses credential IDs, client data and RP IDs", () => {
        expect(
            Array.from(
                credentialIdBytes("00000000-0000-4000-8000-00000000000f")
            ).slice(0, 2)
        ).toEqual([0, 0]);
        expect(
            credentialIdBytes("00000000-0000-4000-8000-00000000000f")
        ).toHaveLength(16);
        const encoded = bytesToB64Url(Uint8Array.of(251, 255, 0, 16));
        expect(Array.from(b64UrlToBytes(encoded))).toEqual([251, 255, 0, 16]);
        const data = JSON.parse(
            new TextDecoder().decode(
                clientDataJson("webauthn.get", "abc", "https://example.com")
            )
        );
        expect(data).toEqual({
            type: "webauthn.get",
            challenge: "abc",
            origin: "https://example.com",
            crossOrigin: false,
        });
        expect(isValidRpId("example.com", "https://login.example.com")).toBe(
            true
        );
        expect(isValidRpId("login.example.com", "https://example.com")).toBe(
            false
        );
        expect(isValidRpId("evil.com", "https://example.com")).toBe(false);
        expect(isValidRpId("localhost", "http://localhost:8791")).toBe(true);
        expect(isValidRpId("com", "https://evil.com")).toBe(false);
        expect(isValidRpId("co.uk", "https://evil.co.uk")).toBe(false);
        expect(isValidRpId("workers.dev", "https://evil.workers.dev")).toBe(
            false
        );
        expect(isValidRpId("github.io", "https://evil.github.io")).toBe(false);
        expect(
            isValidRpId("evil.github.io", "https://evil.github.io")
        ).toBe(true);
        expect(isValidRpId("example.com", "http://example.com")).toBe(false);
        expect(isValidRpId("example.com", "https://evil-example.com")).toBe(
            false
        );
        expect(isValidRpId("www.example.com", "https://www.example.com")).toBe(
            true
        );
        expect(
            isValidRpId("accounts.google.com", "https://accounts.google.com")
        ).toBe(true);
        expect(
            isValidRpId("www.example.com", "https://example.com")
        ).toBe(false);
    });
});

describe("passkey cipher storage", () => {
    const userKey = symmetricKeyFromBytes(randomBytes(64));

    it("round-trips encrypted fido2Credentials with Vaultwarden's field names", async () => {
        const encrypt = (value: string) => encryptString(userKey, value);
        const rawCredential: RawFido2Credential = {
            credentialId: await encrypt("00000000-0000-4000-8000-00000000000f"),
            keyType: await encrypt("public-key"),
            keyAlgorithm: await encrypt("ECDSA"),
            keyCurve: await encrypt("P-256"),
            keyValue: await encrypt("cHJpdmF0ZS1rZXk="),
            rpId: await encrypt("example.com"),
            userHandle: await encrypt("dXNlci0x"),
            userName: await encrypt("ada@example.com"),
            counter: await encrypt("0"),
            rpName: await encrypt("Example"),
            userDisplayName: await encrypt("Ada"),
            discoverable: await encrypt("true"),
            creationDate: "2026-01-01T00:00:00.000Z",
        };
        const raw: RawCipher = {
            id: "cipher-passkey",
            type: 1,
            name: await encrypt("Example"),
            login: {
                username: await encrypt("ada@example.com"),
                password: null,
                totp: null,
                uris: [{ uri: await encrypt("https://example.com") }],
                fido2Credentials: [rawCredential],
            },
        };
        const [item] = await decryptCiphers(userKey, [raw]);
        expect(item.passkeys).toHaveLength(1);
        expect(item.passkeys?.[0]).toMatchObject({
            credentialId: "00000000-0000-4000-8000-00000000000f",
            keyValue: "cHJpdmF0ZS1rZXk=",
            rpId: "example.com",
            userName: "ada@example.com",
            counter: 0,
            discoverable: true,
            creationDate: "2026-01-01T00:00:00.000Z",
        });

        const payload = await encryptItemInput(userKey, {
            type: 1,
            name: "Example",
            login: {
                username: "ada@example.com",
                password: "",
                uris: ["https://example.com"],
            },
            passkeys: item.passkeys,
        });
        const login = payload.login as {
            fido2Credentials: Record<string, string | null>[];
        };
        expect(login.fido2Credentials).toHaveLength(1);
        expect(
            await decryptString(
                userKey,
                login.fido2Credentials[0].rpId as string
            )
        ).toBe("example.com");
        expect(
            await decryptString(
                userKey,
                login.fido2Credentials[0].credentialId as string
            )
        ).toBe("00000000-0000-4000-8000-00000000000f");
        expect(
            await decryptString(
                userKey,
                login.fido2Credentials[0].counter as string
            )
        ).toBe("0");
        expect(
            await decryptString(
                userKey,
                login.fido2Credentials[0].discoverable as string
            )
        ).toBe("true");
        expect(login.fido2Credentials[0].creationDate).toBe(
            "2026-01-01T00:00:00.000Z"
        );

        const cleared = await encryptItemInput(userKey, {
            type: 1,
            name: "Example",
            login: {
                username: "ada@example.com",
                password: "",
                uris: ["https://example.com"],
            },
            passkeys: [],
        });
        expect(
            (cleared.login as { fido2Credentials?: unknown[] }).fido2Credentials
        ).toEqual([]);
    });
});
