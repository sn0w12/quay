import type { RawCipher, RawFolder, SyncResponse } from "./types";

export class ApiError extends Error {
    status: number;
    code: string | null;

    constructor(message: string, status: number, code: string | null = null) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
    }
}

export class TwoFactorRequiredError extends Error {
    methods: number[];
    token: string;

    constructor(methods: number[], token: string, message: string) {
        super(message);
        this.name = "TwoFactorRequiredError";
        this.methods = methods;
        this.token = token;
    }
}

export interface PreloginResponse {
    kdf: number;
    kdfIterations: number;
    kdfMemory: number | null;
    kdfParallelism: number | null;
}

export interface TokenResponse {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    key: string | null;
    kdf: number | null;
    kdfIterations: number | null;
    kdfMemory: number | null;
    kdfParallelism: number | null;
}

export interface TwoFactorInput {
    provider: number;
    token: string;
    remember?: boolean;
}

export function normalizeServerUrl(value: string): string {
    let url = value.trim();
    if (!url) throw new Error("Enter your Vaultwarden server URL");
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`;
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        throw new Error("That server URL is not valid");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error("The server URL must use https://");
    }
    if (parsed.username || parsed.password) {
        throw new Error("The server URL must not include credentials");
    }
    if (parsed.protocol === "http:") {
        const hostname = parsed.hostname.toLowerCase();
        const loopback =
            hostname === "localhost" ||
            hostname === "127.0.0.1" ||
            hostname === "[::1]" ||
            hostname === "::1";
        if (!loopback) {
            throw new Error("The server URL must use https://");
        }
    }
    parsed.hash = "";
    parsed.search = "";
    return parsed.toString().replace(/\/+$/, "");
}

function pick(record: Record<string, unknown>, ...names: string[]): unknown {
    for (const name of names) {
        if (record[name] !== undefined && record[name] !== null)
            return record[name];
        const lower = name.charAt(0).toLowerCase() + name.slice(1);
        if (record[lower] !== undefined && record[lower] !== null)
            return record[lower];
        const upper = name.charAt(0).toUpperCase() + name.slice(1);
        if (record[upper] !== undefined && record[upper] !== null)
            return record[upper];
    }
    return undefined;
}

function pickString(
    record: Record<string, unknown>,
    ...names: string[]
): string | null {
    const value = pick(record, ...names);
    return typeof value === "string" && value.length > 0 ? value : null;
}

function pickNumber(
    record: Record<string, unknown>,
    ...names: string[]
): number | null {
    const value = pick(record, ...names);
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
    const text = await response.text();
    if (!text) return {};
    try {
        const parsed = JSON.parse(text);
        return parsed && typeof parsed === "object"
            ? (parsed as Record<string, unknown>)
            : {};
    } catch {
        return { message: text.slice(0, 300) };
    }
}

function describeError(body: Record<string, unknown>, status: number): string {
    const model = body.errorModel;
    const modelMessage =
        model && typeof model === "object"
            ? pickString(model as Record<string, unknown>, "message")
            : null;
    const description = pickString(
        body,
        "error_description",
        "errorDescription"
    );
    const message = pickString(body, "message", "error");
    const text = description ?? modelMessage ?? message;
    if (text) return text;
    if (status === 404)
        return "The server did not find that endpoint. Check the Vaultwarden URL.";
    return `Request failed with status ${status}`;
}

export async function prelogin(
    baseUrl: string,
    email: string
): Promise<PreloginResponse> {
    const response = await fetch(`${baseUrl}/identity/accounts/prelogin`, {
        method: "POST",
        credentials: "omit",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
        },
        body: JSON.stringify({ email }),
    });
    const body = await readJson(response);
    if (!response.ok) {
        throw new ApiError(
            describeError(body, response.status),
            response.status,
            pickString(body, "error")
        );
    }
    const kdf = pickNumber(body, "kdf") ?? 0;
    const iterations =
        pickNumber(body, "kdfIterations", "iterations") ?? 600000;
    return {
        kdf,
        kdfIterations: iterations,
        kdfMemory: pickNumber(body, "kdfMemory", "memory"),
        kdfParallelism: pickNumber(body, "kdfParallelism", "parallelism"),
    };
}

function parseTokenResponse(body: Record<string, unknown>): TokenResponse {
    const accessToken = pickString(body, "access_token", "accessToken");
    if (!accessToken) {
        throw new ApiError(describeError(body, 200), 200, "invalid_response");
    }
    return {
        accessToken,
        refreshToken: pickString(body, "refresh_token", "refreshToken") ?? "",
        expiresIn: pickNumber(body, "expires_in", "expiresIn") ?? 3600,
        key: pickString(body, "key"),
        kdf: pickNumber(body, "kdf"),
        kdfIterations: pickNumber(body, "kdfIterations"),
        kdfMemory: pickNumber(body, "kdfMemory"),
        kdfParallelism: pickNumber(body, "kdfParallelism"),
    };
}

function throwTokenError(body: Record<string, unknown>, status: number): never {
    const description =
        pickString(body, "error_description", "errorDescription") ?? "";
    if (
        /two[\s-]?factor/i.test(description) ||
        Array.isArray(pick(body, "twoFactorProviders"))
    ) {
        const rawProviders = pick(body, "twoFactorProviders");
        const methods = Array.isArray(rawProviders)
            ? rawProviders.filter((x): x is number => typeof x === "number")
            : [];
        throw new TwoFactorRequiredError(
            methods,
            pickString(body, "twoFactorToken") ?? "",
            "Two-factor authentication is required"
        );
    }
    throw new ApiError(
        describeError(body, status),
        status,
        pickString(body, "error")
    );
}

export interface LoginParams {
    baseUrl: string;
    email: string;
    masterPasswordHash: string;
    deviceId: string;
    deviceName?: string;
    twoFactor?: TwoFactorInput;
}

export async function login(params: LoginParams): Promise<TokenResponse> {
    const form = new URLSearchParams();
    form.set("grant_type", "password");
    form.set("username", params.email);
    form.set("password", params.masterPasswordHash);
    form.set("scope", "api offline_access");
    form.set("client_id", "web");
    form.set("deviceType", "9");
    form.set("deviceIdentifier", params.deviceId);
    form.set("deviceName", params.deviceName ?? "Helium");
    if (params.twoFactor) {
        form.set("twoFactorToken", params.twoFactor.token);
        form.set("twoFactorProvider", String(params.twoFactor.provider));
        form.set("twoFactorRemember", params.twoFactor.remember ? "1" : "0");
    }
    const response = await fetch(`${params.baseUrl}/identity/connect/token`, {
        method: "POST",
        credentials: "omit",
        headers: {
            "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
            Accept: "application/json",
        },
        body: form.toString(),
    });
    const body = await readJson(response);
    if (!response.ok) throwTokenError(body, response.status);
    return parseTokenResponse(body);
}

export async function refreshToken(
    baseUrl: string,
    refresh: string
): Promise<TokenResponse> {
    const form = new URLSearchParams();
    form.set("grant_type", "refresh_token");
    form.set("client_id", "web");
    form.set("refresh_token", refresh);
    const response = await fetch(`${baseUrl}/identity/connect/token`, {
        method: "POST",
        credentials: "omit",
        headers: {
            "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
            Accept: "application/json",
        },
        body: form.toString(),
    });
    const body = await readJson(response);
    if (!response.ok) throwTokenError(body, response.status);
    return parseTokenResponse(body);
}

export async function fetchSync(
    baseUrl: string,
    accessToken: string
): Promise<SyncResponse> {
    const response = await fetch(`${baseUrl}/api/sync`, {
        credentials: "omit",
        cache: "no-store",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: "application/json",
        },
    });
    const body = await readJson(response);
    if (!response.ok) {
        throw new ApiError(
            describeError(body, response.status),
            response.status,
            pickString(body, "error")
        );
    }
    return body as SyncResponse;
}

export async function createCipher(
    baseUrl: string,
    accessToken: string,
    payload: Record<string, unknown>
): Promise<void> {
    const response = await fetch(`${baseUrl}/api/ciphers`, {
        method: "POST",
        credentials: "omit",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
            Accept: "application/json",
        },
        body: JSON.stringify(payload),
    });
    if (!response.ok) {
        const body = await readJson(response);
        throw new ApiError(
            describeError(body, response.status),
            response.status,
            pickString(body, "error")
        );
    }
}

export async function updateCipher(
    baseUrl: string,
    accessToken: string,
    id: string,
    payload: Record<string, unknown>
): Promise<void> {
    const response = await fetch(
        `${baseUrl}/api/ciphers/${encodeURIComponent(id)}`,
        {
            method: "PUT",
            credentials: "omit",
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
                Accept: "application/json",
            },
            body: JSON.stringify(payload),
        }
    );
    if (!response.ok) {
        const body = await readJson(response);
        throw new ApiError(
            describeError(body, response.status),
            response.status,
            pickString(body, "error")
        );
    }
}

export async function deleteCipher(
    baseUrl: string,
    accessToken: string,
    id: string
): Promise<void> {
    const url = `${baseUrl}/api/ciphers/${encodeURIComponent(id)}`;
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
    };
    const response = await fetch(`${url}/delete`, {
        method: "PUT",
        credentials: "omit",
        headers,
    });
    if (response.ok) return;
    if (response.status === 404 || response.status === 405) {
        // Older Vaultwarden versions used DELETE on the cipher itself for a soft delete.
        const legacy = await fetch(url, {
            method: "DELETE",
            credentials: "omit",
            headers,
        });
        if (legacy.ok || legacy.status === 404) return;
        const body = await readJson(legacy);
        throw new ApiError(
            describeError(body, legacy.status),
            legacy.status,
            pickString(body, "error")
        );
    }
    const body = await readJson(response);
    throw new ApiError(
        describeError(body, response.status),
        response.status,
        pickString(body, "error")
    );
}

export type { RawCipher, RawFolder };
