function b64Url(bytes: Uint8Array): string {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary)
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
}

function fromB64Url(value: string): ArrayBuffer {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
}

function serialize(value: unknown): unknown {
    if (value instanceof ArrayBuffer) return b64Url(new Uint8Array(value));
    if (ArrayBuffer.isView(value)) {
        return b64Url(
            new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
        );
    }
    if (Array.isArray(value)) return value.map(serialize);
    if (value && typeof value === "object") {
        const result: Record<string, unknown> = {};
        for (const [key, item] of Object.entries(value)) {
            if (typeof item === "function" || key === "signal") continue;
            result[key] = serialize(item);
        }
        return result;
    }
    return value;
}

function buildCredential(
    op: "create" | "get",
    data: Record<string, unknown>,
    credProps: boolean
): unknown {
    const id = String(data.credentialId ?? "");
    const rawId = fromB64Url(id);
    const clientDataJSON = fromB64Url(String(data.clientDataJSON ?? ""));
    const transports = Array.isArray(data.transports)
        ? [...(data.transports as string[])]
        : ["internal", "hybrid"];
    const publicKeyAlgorithm =
        typeof data.publicKeyAlgorithm === "number"
            ? data.publicKeyAlgorithm
            : -7;
    const extensionResults = (): Record<string, unknown> =>
        credProps ? { credProps: { rk: true } } : {};
    const response =
        op === "create"
            ? {
                  clientDataJSON,
                  attestationObject: fromB64Url(
                      String(data.attestationObject ?? "")
                  ),
                  getTransports: () => transports,
                  getAuthenticatorData: () =>
                      fromB64Url(String(data.authenticatorData ?? "")),
                  getPublicKey: () => fromB64Url(String(data.publicKey ?? "")),
                  getPublicKeyAlgorithm: () => publicKeyAlgorithm,
              }
            : {
                  clientDataJSON,
                  authenticatorData: fromB64Url(
                      String(data.authenticatorData ?? "")
                  ),
                  signature: fromB64Url(String(data.signature ?? "")),
                  userHandle:
                      typeof data.userHandle === "string"
                          ? fromB64Url(data.userHandle)
                          : null,
              };
    const credential = {
        id,
        rawId,
        type: "public-key",
        authenticatorAttachment: "platform",
        response,
        getClientExtensionResults: extensionResults,
        toJSON() {
            return {
                id,
                rawId: id,
                type: "public-key",
                authenticatorAttachment: "platform",
                clientExtensionResults: extensionResults(),
                response:
                    op === "create"
                        ? {
                              clientDataJSON: String(
                                  data.clientDataJSON ?? ""
                              ),
                              authenticatorData: String(
                                  data.authenticatorData ?? ""
                              ),
                              transports,
                              publicKey: String(data.publicKey ?? ""),
                              publicKeyAlgorithm,
                              attestationObject: String(
                                  data.attestationObject ?? ""
                              ),
                          }
                        : {
                              clientDataJSON: String(
                                  data.clientDataJSON ?? ""
                              ),
                              authenticatorData: String(
                                  data.authenticatorData ?? ""
                              ),
                              signature: String(data.signature ?? ""),
                              userHandle: data.userHandle ?? null,
                          },
            };
        },
    };
    try {
        if (typeof PublicKeyCredential !== "undefined") {
            Object.setPrototypeOf(credential, PublicKeyCredential.prototype);
        }
    } catch {
        // Some browsers do not allow prototype changes here.
    }
    try {
        const responsePrototype =
            op === "create"
                ? typeof AuthenticatorAttestationResponse !== "undefined"
                    ? AuthenticatorAttestationResponse.prototype
                    : null
                : typeof AuthenticatorAssertionResponse !== "undefined"
                  ? AuthenticatorAssertionResponse.prototype
                  : null;
        if (responsePrototype) {
            Object.setPrototypeOf(response, responsePrototype);
        }
    } catch {
        // Some browsers do not allow prototype changes here.
    }
    return credential;
}

interface RequestTiming {
    signal?: AbortSignal;
    timeout?: number;
    conditional?: boolean;
}

function runRequest(
    op: "create" | "get",
    publicKey: unknown,
    timing: RequestTiming
): Promise<unknown> {
    if (timing.signal?.aborted) {
        return Promise.reject(
            new DOMException("The operation was aborted", "AbortError")
        );
    }
    const credProps =
        op === "create" &&
        Boolean(
            (
                publicKey as
                    | { extensions?: { credProps?: unknown } | null }
                    | null
                    | undefined
            )?.extensions?.credProps
        );
    return new Promise((resolve, reject) => {
        const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | null = null;

        function cleanup() {
            window.removeEventListener("message", onMessage);
            timing.signal?.removeEventListener("abort", onAbort);
            if (timer !== null) clearTimeout(timer);
        }

        function cancel() {
            window.postMessage({ source: "vw-webauthn-cancel", id }, "*");
        }

        function fail(name: string, message: string) {
            if (settled) return;
            settled = true;
            cleanup();
            cancel();
            reject(new DOMException(message, name));
        }

        function onAbort() {
            fail("AbortError", "The operation was aborted");
        }

        function onMessage(event: MessageEvent) {
            const data = event.data as {
                source?: string;
                id?: string;
                ok?: boolean;
                data?: Record<string, unknown>;
                error?: { name?: string; message?: string };
            } | null;
            if (
                event.source !== window ||
                !data ||
                data.source !== "vw-webauthn-response" ||
                data.id !== id ||
                settled
            ) {
                return;
            }
            settled = true;
            cleanup();
            if (data.ok && data.data) {
                resolve(buildCredential(op, data.data, credProps));
                return;
            }
            reject(
                new DOMException(
                    data.error?.message || "The operation was cancelled",
                    data.error?.name || "NotAllowedError"
                )
            );
        }

        window.addEventListener("message", onMessage);
        timing.signal?.addEventListener("abort", onAbort, { once: true });
        if (
            !timing.conditional &&
            typeof timing.timeout === "number" &&
            timing.timeout > 0 &&
            Number.isFinite(timing.timeout)
        ) {
            timer = setTimeout(
                () => fail("TimeoutError", "The operation timed out"),
                timing.timeout
            );
        }
        window.postMessage(
            {
                source: "vw-webauthn",
                id,
                op,
                payload: serialize(publicKey),
                conditional: Boolean(timing.conditional),
            },
            "*"
        );
    });
}

export function installWebAuthnShim(): void {
    const flag = window as unknown as Record<string, unknown>;
    if (flag.__vwWebAuthnShim) return;
    flag.__vwWebAuthnShim = true;

    const credentials = navigator.credentials;
    if (!credentials) return;
    const originalCreate = credentials.create.bind(credentials);
    const originalGet = credentials.get.bind(credentials);

    credentials.create = ((options?: CredentialCreationOptions) => {
        const publicKey = (
            options as { publicKey?: { timeout?: number } | null } | undefined
        )?.publicKey;
        if (!publicKey) return originalCreate(options);
        return runRequest("create", publicKey, {
            signal: options?.signal ?? undefined,
            timeout:
                typeof publicKey.timeout === "number"
                    ? publicKey.timeout
                    : undefined,
        });
    }) as typeof credentials.create;

    credentials.get = ((options?: CredentialRequestOptions) => {
        const publicKey = (
            options as { publicKey?: { timeout?: number } | null } | undefined
        )?.publicKey;
        if (!publicKey) return originalGet(options);
        const mediation = (options as { mediation?: string } | undefined)
            ?.mediation;
        return runRequest("get", publicKey, {
            signal: options?.signal ?? undefined,
            timeout:
                typeof publicKey.timeout === "number"
                    ? publicKey.timeout
                    : undefined,
            conditional: mediation === "conditional",
        });
    }) as typeof credentials.get;

    try {
        if (typeof PublicKeyCredential !== "undefined") {
            const pk = PublicKeyCredential as unknown as Record<
                string,
                unknown
            >;
            pk.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
            pk.isConditionalMediationAvailable = async () => true;
        }
    } catch {
        // Ignore read-only browser implementations.
    }
}
