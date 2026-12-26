import { describe, expect, it } from "vitest";

import {
    decryptCiphers,
    decryptFolders,
    encryptItemInput,
    mergeItemInput,
} from "@/lib/ciphers";
import {
    bytesToB64,
    decryptString,
    encryptBytes,
    encryptString,
    randomBytes,
    symmetricKeyFromBytes,
    utf8ToBytes,
} from "@/lib/crypto";
import {
    CipherType,
    type RawCipher,
    type RawFolder,
    type RawProfile,
    type VaultItem,
} from "@/lib/types";

const userKey = symmetricKeyFromBytes(randomBytes(64));

async function makeRawCipher(
    overrides: Partial<RawCipher> = {}
): Promise<RawCipher> {
    return {
        id: "cipher-1",
        type: CipherType.Login,
        name: await encryptString(userKey, "GitHub"),
        notes: await encryptString(userKey, "Work account"),
        favorite: true,
        folderId: "folder-1",
        login: {
            username: await encryptString(userKey, "ada"),
            password: await encryptString(userKey, "s3cret!"),
            totp: null,
            uris: [
                {
                    uri: await encryptString(
                        userKey,
                        "https://github.com/login"
                    ),
                },
            ],
        },
        ...overrides,
    };
}

describe("cipher encryption", () => {
    it("decrypts login ciphers and skips deleted, org-owned, and unsupported items", async () => {
        const login = await makeRawCipher();
        const deleted = await makeRawCipher({
            id: "deleted",
            deletedDate: "2026-01-01T00:00:00Z",
        });
        const shared = await makeRawCipher({
            id: "shared",
            organizationId: "org-1",
        });
        const note = await makeRawCipher({ id: "note", type: 2 });
        const broken = await makeRawCipher({
            id: "broken",
            name: "2.bad|data|mac",
        });

        const items = await decryptCiphers(userKey, [
            login,
            deleted,
            shared,
            note,
            broken,
        ]);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            id: "cipher-1",
            type: CipherType.Login,
            name: "GitHub",
            notes: "Work account",
            favorite: true,
            folderId: "folder-1",
            login: {
                username: "ada",
                password: "s3cret!",
                uris: ["https://github.com/login"],
            },
        });
    });

    it("decrypts ciphers protected by a per-cipher key", async () => {
        const cipherKeyText = "k".repeat(64);
        const cipherKey = symmetricKeyFromBytes(utf8ToBytes(cipherKeyText));
        const raw: RawCipher = {
            id: "keyed",
            type: CipherType.Login,
            key: await encryptString(userKey, cipherKeyText),
            name: await encryptString(cipherKey, "Cloudflare"),
            login: {
                username: await encryptString(cipherKey, "ada@example.com"),
                password: await encryptString(cipherKey, "cf-password"),
                uris: [
                    {
                        uri: await encryptString(
                            cipherKey,
                            "https://dash.cloudflare.com/login"
                        ),
                    },
                ],
            },
        };
        const [item] = await decryptCiphers(userKey, [raw]);
        expect(item).toMatchObject({
            id: "keyed",
            name: "Cloudflare",
            login: {
                username: "ada@example.com",
                password: "cf-password",
                uris: ["https://dash.cloudflare.com/login"],
            },
        });
    });

    it("decrypts organization ciphers using the wrapped organization key", async () => {
        const keyPair = (await crypto.subtle.generateKey(
            {
                name: "RSA-OAEP",
                modulusLength: 2048,
                publicExponent: new Uint8Array([1, 0, 1]),
                hash: "SHA-1",
            },
            true,
            ["encrypt", "decrypt"]
        )) as CryptoKeyPair;
        const pkcs8 = new Uint8Array(
            await crypto.subtle.exportKey("pkcs8", keyPair.privateKey)
        ) as Uint8Array<ArrayBuffer>;
        const orgKeyBytes = randomBytes(64);
        const orgKey = symmetricKeyFromBytes(orgKeyBytes);
        const encryptedOrgKey =
            "4." +
            bytesToB64(
                new Uint8Array(
                    await crypto.subtle.encrypt(
                        { name: "RSA-OAEP" },
                        keyPair.publicKey,
                        orgKeyBytes
                    )
                )
            );
        const profile: RawProfile = {
            privateKey: await encryptBytes(userKey, pkcs8),
            organizations: [{ id: "org-1", key: encryptedOrgKey }],
        };
        const raw: RawCipher = {
            id: "shared",
            organizationId: "org-1",
            type: CipherType.Login,
            name: await encryptString(orgKey, "Shared Cloudflare"),
            login: {
                username: await encryptString(orgKey, "org-user"),
                password: await encryptString(orgKey, "org-pass"),
                uris: [
                    {
                        uri: await encryptString(
                            orgKey,
                            "https://dash.cloudflare.com"
                        ),
                    },
                ],
            },
        };
        const [item] = await decryptCiphers(userKey, [raw], profile);
        expect(item).toMatchObject({
            id: "shared",
            organizationId: "org-1",
            name: "Shared Cloudflare",
            login: {
                username: "org-user",
                password: "org-pass",
                uris: ["https://dash.cloudflare.com"],
            },
        });
    });

    it("decrypts card ciphers", async () => {
        const raw: RawCipher = {
            id: "card-1",
            type: CipherType.Card,
            name: await encryptString(userKey, "Travel card"),
            card: {
                cardholderName: await encryptString(userKey, "Ada Lovelace"),
                brand: await encryptString(userKey, "Visa"),
                number: await encryptString(userKey, "4242 4242 4242 4242"),
                expMonth: await encryptString(userKey, "04"),
                expYear: await encryptString(userKey, "2028"),
                code: await encryptString(userKey, "123"),
            },
        };
        const [item] = await decryptCiphers(userKey, [raw]);
        expect(item.type).toBe(CipherType.Card);
        expect(item.login).toBeNull();
        expect(item.identity).toBeNull();
        expect(item.card).toEqual({
            cardholderName: "Ada Lovelace",
            brand: "Visa",
            number: "4242 4242 4242 4242",
            expMonth: "04",
            expYear: "2028",
            code: "123",
        });
    });

    it("encrypts card fields and nulls empty ones", async () => {
        const payload = await encryptItemInput(userKey, {
            type: CipherType.Card,
            name: "Travel card",
            card: {
                cardholderName: "Ada Lovelace",
                brand: "Visa",
                number: "4242 4242 4242 4242",
                expMonth: "04",
                expYear: "2028",
                code: "",
            },
        });
        const card = payload.card as Record<string, string | null>;
        expect(await decryptString(userKey, card.cardholderName!)).toBe(
            "Ada Lovelace"
        );
        expect(await decryptString(userKey, card.brand!)).toBe("Visa");
        expect(await decryptString(userKey, card.number!)).toBe(
            "4242 4242 4242 4242"
        );
        expect(await decryptString(userKey, card.expMonth!)).toBe("04");
        expect(await decryptString(userKey, card.expYear!)).toBe("2028");
        expect(card.code).toBeNull();
    });

    it("decrypts identity ciphers", async () => {
        const raw: RawCipher = {
            id: "id-1",
            type: CipherType.Identity,
            name: await encryptString(userKey, "Home"),
            identity: {
                firstName: await encryptString(userKey, "Ada"),
                lastName: await encryptString(userKey, "Lovelace"),
                email: await encryptString(userKey, "ada@example.com"),
            },
        };
        const [item] = await decryptCiphers(userKey, [raw]);
        expect(item.type).toBe(CipherType.Identity);
        expect(item.identity?.firstName).toBe("Ada");
        expect(item.identity?.email).toBe("ada@example.com");
        expect(item.identity?.phone).toBe("");
    });

    it("encrypts a login item into Vaultwarden's payload shape", async () => {
        const payload = await encryptItemInput(
            userKey,
            {
                type: CipherType.Login,
                name: "Example",
                notes: "note",
                folderId: "folder-1",
                login: {
                    username: "user",
                    password: "pass",
                    uris: ["https://example.com", "  "],
                },
            },
            "user-1"
        );
        expect(payload.encryptedFor).toBe("user-1");
        expect(payload.type).toBe(CipherType.Login);
        expect(payload.folderId).toBe("folder-1");
        expect(typeof payload.name).toBe("string");
        expect(await decryptString(userKey, payload.name as string)).toBe(
            "Example"
        );
        expect(await decryptString(userKey, payload.notes as string)).toBe(
            "note"
        );
        const login = payload.login as {
            username: string;
            password: string;
            uris: { uri: string }[];
        };
        expect(await decryptString(userKey, login.username)).toBe("user");
        expect(await decryptString(userKey, login.password)).toBe("pass");
        expect(login.uris).toHaveLength(1);
        expect(await decryptString(userKey, login.uris[0].uri)).toBe(
            "https://example.com"
        );
    });

    it("encrypts identity fields and nulls empty ones", async () => {
        const payload = await encryptItemInput(userKey, {
            type: CipherType.Identity,
            name: "Me",
            identity: { firstName: "Ada", lastName: "Lovelace", email: "" },
        });
        const identity = payload.identity as Record<string, string | null>;
        expect(await decryptString(userKey, identity.firstName!)).toBe("Ada");
        expect(await decryptString(userKey, identity.lastName!)).toBe(
            "Lovelace"
        );
        expect(identity.email).toBeNull();
    });

    it("decrypts reprompt and totp fields", async () => {
        const raw = await makeRawCipher({
            reprompt: 2,
            login: {
                username: await encryptString(userKey, "ada"),
                password: await encryptString(userKey, "s3cret!"),
                totp: await encryptString(userKey, "JBSWY3DPEHPK3PXP"),
                uris: [],
            },
        });
        const [item] = await decryptCiphers(userKey, [raw]);
        expect(item.reprompt).toBe(2);
        expect(item.login?.totp).toBe("JBSWY3DPEHPK3PXP");
    });

    it("encrypts favorite, reprompt, and totp", async () => {
        const payload = await encryptItemInput(userKey, {
            type: CipherType.Login,
            name: "Example",
            favorite: true,
            reprompt: 1,
            login: {
                username: "user",
                password: "pass",
                totp: "JBSWY3DPEHPK3PXP",
                uris: ["https://example.com"],
            },
        });
        expect(payload.favorite).toBe(true);
        expect(payload.reprompt).toBe(1);
        const login = payload.login as { totp: string };
        expect(await decryptString(userKey, login.totp)).toBe(
            "JBSWY3DPEHPK3PXP"
        );
    });

    it("merges updates without dropping omitted fields", () => {
        const existing: VaultItem = {
            id: "cipher-1",
            type: CipherType.Login,
            name: "GitHub",
            notes: "Work account",
            favorite: true,
            reprompt: 2,
            folderId: "folder-1",
            login: {
                username: "ada",
                password: "old",
                totp: "JBSWY3DPEHPK3PXP",
                uris: ["https://github.com/login"],
            },
            card: null,
            identity: null,
        };

        const merged = mergeItemInput(existing, {
            id: "cipher-1",
            type: CipherType.Login,
            name: "GitHub",
            notes: "Changed",
            login: { password: "new" },
        });
        expect(merged).toMatchObject({
            notes: "Changed",
            favorite: true,
            reprompt: 2,
            folderId: "folder-1",
            login: {
                username: "ada",
                password: "new",
                totp: "JBSWY3DPEHPK3PXP",
                uris: ["https://github.com/login"],
            },
        });

        const cleared = mergeItemInput(existing, {
            id: "cipher-1",
            type: CipherType.Login,
            name: "GitHub",
            notes: "",
            favorite: false,
            reprompt: 0,
            folderId: null,
            login: { username: "", password: "", totp: "", uris: [] },
        });
        expect(cleared).toMatchObject({
            notes: "",
            favorite: false,
            reprompt: 0,
            folderId: null,
            login: { username: "", password: "", totp: "", uris: [] },
        });
    });

    it("preserves omitted card fields and applies explicit ones", () => {
        const existing: VaultItem = {
            id: "card-1",
            type: CipherType.Card,
            name: "Travel card",
            notes: "No foreign fees",
            favorite: true,
            reprompt: 0,
            folderId: null,
            login: null,
            card: {
                cardholderName: "Ada Lovelace",
                brand: "Visa",
                number: "4242 4242 4242 4242",
                expMonth: "04",
                expYear: "2028",
                code: "123",
            },
            identity: null,
        };

        const merged = mergeItemInput(existing, {
            id: "card-1",
            type: CipherType.Card,
            name: "Travel card",
            card: { code: "999" },
        });
        expect(merged.card).toEqual({
            cardholderName: "Ada Lovelace",
            brand: "Visa",
            number: "4242 4242 4242 4242",
            expMonth: "04",
            expYear: "2028",
            code: "999",
        });

        const cleared = mergeItemInput(existing, {
            id: "card-1",
            type: CipherType.Card,
            name: "Travel card",
            card: { code: "" },
        });
        expect(cleared.card?.code).toBe("");
        expect(cleared.card?.number).toBe("4242 4242 4242 4242");
    });

    it("decrypts folders and skips broken names", async () => {
        const folders: RawFolder[] = [
            { id: "1", name: await encryptString(userKey, "Work") },
            { id: "2", name: "0.invalid" },
        ];
        const result = await decryptFolders(userKey, folders);
        expect(result).toEqual([{ id: "1", name: "Work" }]);
    });
});
