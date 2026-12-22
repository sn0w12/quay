import { afterEach, describe, expect, it, vi } from "vitest";

import {
    ApiError,
    TwoFactorRequiredError,
    login,
    normalizeServerUrl,
    prelogin,
    refreshToken,
} from "@/lib/api";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("normalizeServerUrl", () => {
    it("normalizes scheme, path and trailing slash", () => {
        expect(normalizeServerUrl("vault.example.com/")).toBe(
            "https://vault.example.com"
        );
        expect(
            normalizeServerUrl(" https://vault.example.com/bitwarden/ ")
        ).toBe("https://vault.example.com/bitwarden");
        expect(() => normalizeServerUrl("")).toThrow();
        expect(() => normalizeServerUrl("ftp://vault.example.com")).toThrow();
        expect(normalizeServerUrl("http://localhost:8080")).toBe(
            "http://localhost:8080"
        );
        expect(() => normalizeServerUrl("http://vault.example.com")).toThrow();
        expect(() =>
            normalizeServerUrl("https://user:pass@vault.example.com")
        ).toThrow();
    });
});

describe("identity endpoints", () => {
    it("reads prelogin KDF settings in either casing", async () => {
        const fetchMock = vi.fn(
            async () =>
                new Response(
                    JSON.stringify({
                        kdf: 1,
                        kdfIterations: 3,
                        kdfMemory: 64,
                        kdfParallelism: 4,
                    }),
                    {
                        status: 200,
                    }
                )
        );
        vi.stubGlobal("fetch", fetchMock);
        const result = await prelogin(
            "https://vault.example.com",
            "ada@example.com"
        );
        expect(result).toEqual({
            kdf: 1,
            kdfIterations: 3,
            kdfMemory: 64,
            kdfParallelism: 4,
        });
        const [url, init] = fetchMock.mock.calls[0] as unknown as [
            string,
            RequestInit,
        ];
        expect(url).toBe(
            "https://vault.example.com/identity/accounts/prelogin"
        );
        expect(JSON.parse(String(init.body))).toEqual({
            email: "ada@example.com",
        });
    });

    it("posts a password grant and parses the token response", async () => {
        const fetchMock = vi.fn(
            async () =>
                new Response(
                    JSON.stringify({
                        access_token: "access",
                        refresh_token: "refresh",
                        expires_in: 3600,
                        Key: "2.encrypted-user-key",
                        Kdf: 0,
                        KdfIterations: 600000,
                    }),
                    { status: 200 }
                )
        );
        vi.stubGlobal("fetch", fetchMock);
        const result = await login({
            baseUrl: "https://vault.example.com",
            email: "ada@example.com",
            masterPasswordHash: "hash",
            deviceId: "device-1",
        });
        expect(result).toMatchObject({
            accessToken: "access",
            refreshToken: "refresh",
            expiresIn: 3600,
            key: "2.encrypted-user-key",
        });
        const [url, init] = fetchMock.mock.calls[0] as unknown as [
            string,
            RequestInit,
        ];
        expect(url).toBe("https://vault.example.com/identity/connect/token");
        const body = new URLSearchParams(String(init.body));
        expect(body.get("grant_type")).toBe("password");
        expect(body.get("username")).toBe("ada@example.com");
        expect(body.get("password")).toBe("hash");
        expect(body.get("scope")).toBe("api offline_access");
        expect(body.get("client_id")).toBe("web");
        expect(body.get("deviceIdentifier")).toBe("device-1");
    });

    it("includes two-factor fields when provided", async () => {
        const fetchMock = vi.fn(
            async () =>
                new Response(
                    JSON.stringify({
                        access_token: "a",
                        refresh_token: "r",
                        expires_in: 1,
                        Key: "k",
                    }),
                    {
                        status: 200,
                    }
                )
        );
        vi.stubGlobal("fetch", fetchMock);
        await login({
            baseUrl: "https://vault.example.com",
            email: "ada@example.com",
            masterPasswordHash: "hash",
            deviceId: "device-1",
            twoFactor: { provider: 1, token: "123456" },
        });
        const [, init] = fetchMock.mock.calls[0] as unknown as [
            string,
            RequestInit,
        ];
        const body = new URLSearchParams(String(init.body));
        expect(body.get("twoFactorToken")).toBe("123456");
        expect(body.get("twoFactorProvider")).toBe("1");
    });

    it("surfaces a two-factor challenge", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(
                async () =>
                    new Response(
                        JSON.stringify({
                            error: "invalid_grant",
                            error_description: "Two factor required.",
                            TwoFactorProviders: [1],
                            TwoFactorToken: "challenge",
                        }),
                        { status: 400 }
                    )
            )
        );
        const promise = login({
            baseUrl: "https://vault.example.com",
            email: "ada@example.com",
            masterPasswordHash: "hash",
            deviceId: "device-1",
        });
        await expect(promise).rejects.toBeInstanceOf(TwoFactorRequiredError);
        await expect(promise).rejects.toMatchObject({
            methods: [1],
            token: "challenge",
        });
    });

    it("reports invalid credentials as ApiError", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(
                async () =>
                    new Response(
                        JSON.stringify({
                            error: "invalid_grant",
                            error_description:
                                "Username or password is incorrect.",
                        }),
                        { status: 400 }
                    )
            )
        );
        const promise = refreshToken(
            "https://vault.example.com",
            "bad-refresh"
        );
        await expect(promise).rejects.toBeInstanceOf(ApiError);
        await expect(promise).rejects.toThrow(/incorrect/i);
    });
});
