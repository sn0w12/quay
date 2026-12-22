import { createCipheriv, createHmac, pbkdf2Sync } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
    b64ToBytes,
    bytesToB64,
    bytesToUtf8,
    decryptString,
    deriveMasterKey,
    encryptString,
    hashMasterPassword,
    parseEncString,
    stretchMasterKey,
    symmetricKeyFromBytes,
    utf8ToBytes,
} from "@/lib/crypto";

function referencePbkdf2(
    password: Uint8Array,
    salt: Uint8Array,
    iterations: number
): Uint8Array<ArrayBuffer> {
    return new Uint8Array(
        pbkdf2Sync(
            Buffer.from(password),
            Buffer.from(salt),
            iterations,
            32,
            "sha256"
        )
    );
}

function referenceStretch(masterKey: Uint8Array): {
    encKey: Uint8Array<ArrayBuffer>;
    macKey: Uint8Array<ArrayBuffer>;
} {
    const encKey = createHmac("sha256", masterKey)
        .update(Buffer.from("enc\x01"))
        .digest();
    const macKey = createHmac("sha256", masterKey)
        .update(Buffer.from("mac\x01"))
        .digest();
    return { encKey: new Uint8Array(encKey), macKey: new Uint8Array(macKey) };
}

function referenceEncrypt(
    key: { encKey: Uint8Array; macKey: Uint8Array },
    plaintext: string
): string {
    const iv = Buffer.alloc(16, 7);
    const cipher = createCipheriv("aes-256-cbc", Buffer.from(key.encKey), iv);
    const ct = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final(),
    ]);
    const mac = createHmac("sha256", Buffer.from(key.macKey))
        .update(Buffer.concat([iv, ct]))
        .digest();
    return `2.${iv.toString("base64")}|${ct.toString("base64")}|${mac.toString("base64")}`;
}

describe("key derivation", () => {
    it("matches the reference PBKDF2 and HKDF expansion", async () => {
        const email = "User@Example.com ";
        const password = "correct horse battery staple";
        const iterations = 600_000;
        const masterKey = await deriveMasterKey(password, email, {
            kdf: 0,
            iterations,
        });
        const expectedMaster = referencePbkdf2(
            utf8ToBytes(password),
            utf8ToBytes("user@example.com"),
            iterations
        );
        expect(bytesToB64(masterKey)).toBe(bytesToB64(expectedMaster));

        const stretched = await stretchMasterKey(masterKey);
        const expectedStretch = referenceStretch(expectedMaster);
        expect(bytesToB64(stretched.encKey)).toBe(
            bytesToB64(expectedStretch.encKey)
        );
        expect(bytesToB64(stretched.macKey!)).toBe(
            bytesToB64(expectedStretch.macKey)
        );

        const hash = await hashMasterPassword(masterKey, password);
        const expectedHash = pbkdf2Sync(
            Buffer.from(expectedMaster),
            Buffer.from(password),
            1,
            32,
            "sha256"
        ).toString("base64");
        expect(hash).toBe(expectedHash);
    });

    it("derives a deterministic Argon2id key", async () => {
        const kdf = { kdf: 1, iterations: 2, memory: 16, parallelism: 1 };
        const a = await deriveMasterKey("hunter2", "user@example.com", kdf);
        const b = await deriveMasterKey("hunter2", "user@example.com", kdf);
        const c = await deriveMasterKey("hunter3", "user@example.com", kdf);
        expect(a.length).toBe(32);
        expect(bytesToB64(a)).toBe(bytesToB64(b));
        expect(bytesToB64(a)).not.toBe(bytesToB64(c));
    });

    it("rejects out-of-range KDF parameters", async () => {
        await expect(
            deriveMasterKey("hunter2", "user@example.com", {
                kdf: 0,
                iterations: 1,
            })
        ).rejects.toThrow(/iteration/i);
        await expect(
            deriveMasterKey("hunter2", "user@example.com", {
                kdf: 0,
                iterations: 100_000_000,
            })
        ).rejects.toThrow(/iteration/i);
        await expect(
            deriveMasterKey("hunter2", "user@example.com", {
                kdf: 1,
                iterations: 2,
                memory: 1024 * 1024,
                parallelism: 1,
            })
        ).rejects.toThrow(/memory/i);
        await expect(
            deriveMasterKey("hunter2", "user@example.com", {
                kdf: 1,
                iterations: 1,
                memory: 16,
                parallelism: 1,
            })
        ).rejects.toThrow(/iteration/i);
        await expect(
            deriveMasterKey("hunter2", "user@example.com", {
                kdf: 1,
                iterations: 2,
                memory: 16,
                parallelism: 99,
            })
        ).rejects.toThrow(/parallel/i);
    });
});

describe("EncString", () => {
    const keyBytes = new Uint8Array(64).map((_, index) => index + 1);
    const key = symmetricKeyFromBytes(keyBytes);

    it("rejects unauthenticated legacy type 0 ciphertext", async () => {
        const iv = Buffer.alloc(16, 1).toString("base64");
        const data = Buffer.alloc(16, 2).toString("base64");
        await expect(decryptString(key, `0.${iv}|${data}`)).rejects.toThrow(
            /unsupported encryption type/i
        );
    });

    it("round-trips a type 2 string", async () => {
        const encrypted = await encryptString(key, "pässwörd 🔐");
        expect(encrypted.startsWith("2.")).toBe(true);
        expect(encrypted.split(".")[1].split("|")).toHaveLength(3);
        expect(await decryptString(key, encrypted)).toBe("pässwörd 🔐");
    });

    it("decrypts a reference-encrypted string", async () => {
        const reference = referenceStretch(
            Uint8Array.from({ length: 32 }, (_, index) => index)
        );
        const encrypted = referenceEncrypt(reference, "vault item secret");
        const joinedKey = new Uint8Array(
            reference.encKey.length + reference.macKey.length
        );
        joinedKey.set(reference.encKey);
        joinedKey.set(reference.macKey, reference.encKey.length);
        const referenceKey = symmetricKeyFromBytes(joinedKey);
        expect(await decryptString(referenceKey, encrypted)).toBe(
            "vault item secret"
        );
    });

    it("rejects tampered data", async () => {
        const encrypted = await encryptString(key, "secret");
        const parsed = parseEncString(encrypted);
        const data = new Uint8Array(parsed.data);
        data[0] ^= 1;
        const tampered = `2.${bytesToB64(parsed.iv)}|${bytesToB64(data)}|${bytesToB64(parsed.mac!)}`;
        await expect(decryptString(key, tampered)).rejects.toThrow();
    });

    it("throws on malformed strings", async () => {
        await expect(decryptString(key, "not-an-enc-string")).rejects.toThrow();
        await expect(decryptString(key, "9.aaaa|bbbb|cccc")).rejects.toThrow();
    });

    it("round-trips UTF-8 bytes", () => {
        expect(bytesToUtf8(b64ToBytes(bytesToB64(utf8ToBytes("héllo"))))).toBe(
            "héllo"
        );
    });
});
