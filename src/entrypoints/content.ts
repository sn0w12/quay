import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";

import { invokeFillBest } from "@/content/fillBridge";
import { detectField } from "@/lib/fields";

export default defineContentScript({
    matches: ["<all_urls>"],
    allFrames: true,
    runAt: "document_start",
    main() {
        if (
            Object.prototype.hasOwnProperty.call(
                globalThis,
                "__vwDetectorInstalled"
            )
        ) {
            return;
        }
        Object.defineProperty(globalThis, "__vwDetectorInstalled", {
            value: true,
            configurable: false,
        });

        let installed = false;
        let injecting: Promise<boolean> | null = null;

        function ensureUi(): Promise<boolean> {
            if (installed) return Promise.resolve(true);
            if (!injecting) {
                injecting = browser.runtime
                    .sendMessage({ type: "content.ensureUi" })
                    .then((response: { ok?: boolean } | undefined) => {
                        installed = Boolean(response?.ok);
                        return installed;
                    })
                    .catch(() => false)
                    .finally(() => {
                        injecting = null;
                    });
            }
            return injecting;
        }

        document.addEventListener(
            "focusin",
            (event) => {
                if (!event.isTrusted) return;
                if (installed) return;
                const target = event.composedPath()[0];
                if (!(target instanceof HTMLInputElement)) return;
                if (!detectField(target)) return;
                void ensureUi();
            },
            true
        );

        document.addEventListener(
            "click",
            (event) => {
                if (!event.isTrusted) return;
                if (installed) return;
                const target = event.composedPath()[0];
                if (!(target instanceof HTMLInputElement)) return;
                if (!detectField(target)) return;
                void ensureUi();
            },
            true
        );

        browser.runtime.onMessage.addListener(
            (
                message: { type?: string } | undefined,
                sender: { id?: string }
            ) => {
                if (sender.id !== browser.runtime.id) return;
                if (message?.type !== "content.fillBest") return;
                void ensureUi().then((ok) => {
                    if (ok) invokeFillBest();
                });
            }
        );

        window.addEventListener("message", (event) => {
            if (event.source !== window) return;
            const data = event.data as {
                source?: string;
                id?: string;
                op?: string;
                payload?: unknown;
                conditional?: boolean;
            } | null;
            if (
                data?.source === "vw-webauthn-cancel" &&
                typeof data.id === "string"
            ) {
                browser.runtime
                    .sendMessage({ type: "passkey.cancel", requestId: data.id })
                    .catch(() => {});
                return;
            }
            if (
                !data ||
                data.source !== "vw-webauthn" ||
                typeof data.id !== "string" ||
                (data.op !== "create" && data.op !== "get")
            ) {
                return;
            }
            const id = data.id;
            const respond = (
                response:
                    | { ok: true; data: unknown }
                    | { ok: false; error: { name: string; message: string } }
            ) => {
                window.postMessage(
                    { source: "vw-webauthn-response", id, ...response },
                    "*"
                );
            };
            browser.runtime
                .sendMessage({
                    type:
                        data.op === "create" ? "passkey.create" : "passkey.get",
                    options: data.payload,
                    requestId: id,
                    conditional: Boolean(data.conditional),
                })
                .then(
                    (
                        response:
                            | {
                                  ok?: boolean;
                                  data?: unknown;
                                  error?: { name?: string; message?: string };
                              }
                            | undefined
                    ) => {
                        if (response?.ok) {
                            respond({ ok: true, data: response.data });
                        } else {
                            respond({
                                ok: false,
                                error: {
                                    name:
                                        response?.error?.name ||
                                        "NotAllowedError",
                                    message:
                                        response?.error?.message ||
                                        "The passkey request was cancelled",
                                },
                            });
                        }
                    }
                )
                .catch((error: unknown) => {
                    respond({
                        ok: false,
                        error: {
                            name: "NotAllowedError",
                            message:
                                error instanceof Error
                                    ? error.message
                                    : String(error),
                        },
                    });
                });
        });
    },
});
