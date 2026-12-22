import { browser } from "wxt/browser";

import type { ItemInput, VaultSnapshot } from "./types";

export interface TwoFactorChallenge {
    methods: number[];
    token: string;
}

export interface TwoFactorPayload {
    provider: number;
    token: string;
}

export interface VaultStatus {
    state: "setup" | "locked" | "unlocked";
    email: string | null;
    serverUrl: string;
    syncedAt: number | null;
    lockTimeoutMinutes: number;
    hasCachedVault: boolean;
}

export type VaultRequest =
    | { type: "vault.status" }
    | {
          type: "vault.login";
          serverUrl: string;
          email: string;
          password: string;
          twoFactor?: TwoFactorPayload;
      }
    | { type: "vault.unlock"; password: string }
    | { type: "vault.lock" }
    | { type: "vault.logout" }
    | { type: "vault.sync" }
    | { type: "vault.list" }
    | { type: "vault.saveItem"; item: ItemInput }
    | { type: "vault.deleteItem"; id: string }
    | {
          type: "vault.saveGenerated";
          name: string;
          username: string;
          password: string;
          uri: string;
      }
    | {
          type: "vault.updatePassword";
          id: string;
          password: string;
      }
    | { type: "vault.deletePasskey"; id: string; credentialId: string }
    | {
          type: "vault.matches";
          kind: "login" | "identity" | "card";
      }
    | {
          type: "vault.reveal";
          kind: "login" | "identity" | "card";
          id: string;
      }
    | { type: "vault.settings"; lockTimeoutMinutes: number };

export type VaultResponse<T = unknown> =
    | { ok: true; data: T }
    | {
          ok: false;
          error: string;
          code?: string;
          twoFactor?: TwoFactorChallenge;
      };

export interface ContentFillCommand {
    type: "content.fillBest";
    tabId?: number;
}

export class RemoteError extends Error {
    code: string | undefined;
    twoFactor: TwoFactorChallenge | undefined;

    constructor(
        message: string,
        code?: string,
        twoFactor?: TwoFactorChallenge
    ) {
        super(message);
        this.name = "RemoteError";
        this.code = code;
        this.twoFactor = twoFactor;
    }
}

export async function sendVaultRequest<T>(request: VaultRequest): Promise<T> {
    let response: VaultResponse<T> | undefined;
    try {
        response = (await browser.runtime.sendMessage(request)) as
            | VaultResponse<T>
            | undefined;
    } catch (error) {
        throw new Error(
            error instanceof Error
                ? error.message
                : "The extension background is unavailable"
        );
    }
    if (!response) throw new Error("No response from the extension background");
    if (!response.ok)
        throw new RemoteError(
            response.error,
            response.code,
            response.twoFactor
        );
    return response.data;
}

export type { VaultSnapshot };
