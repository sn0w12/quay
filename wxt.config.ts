import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

export default defineConfig({
    srcDir: "src",
    imports: false,
    suppressWarnings: {
        firefoxDataCollection: true,
    },
    manifest: ({ browser, manifestVersion }) => {
        const firefox = browser === "firefox";
        const permissions = ["storage", "alarms", "scripting", "webRequest"];
        if (manifestVersion === 2 || firefox) {
            permissions.push("webRequestBlocking");
        }
        if (manifestVersion === 3) {
            permissions.push("webRequestAuthProvider");
        }
        return {
            name: "Vaultwarden Vault",
            short_name: "Vault",
            description:
                "Autofill logins and identities, generate passwords, and manage items in your Vaultwarden vault.",
            permissions,
            host_permissions: ["<all_urls>"],
            action: {
                default_title: "Vaultwarden Vault",
            },
            commands: {
                "fill-login": {
                    suggested_key: { default: "Alt+Shift+L" },
                    description: "Fill the best matching login",
                },
            },
            ...(firefox
                ? {
                      browser_specific_settings: {
                          gecko: {
                              id: "vaultwarden-extension@local",
                              strict_min_version: "128.0",
                          },
                      },
                  }
                : {}),
            web_accessible_resources: [
                {
                    resources: [
                        "inter-latin.woff2",
                        "instrument-serif-latin-400-normal.woff2",
                    ],
                    matches: ["<all_urls>"],
                },
            ],
        };
    },
    vite: () => ({
        plugins: [solid(), tailwindcss()],
        optimizeDeps: { exclude: ["@ui-sdk/core"] },
        build: {
            target: "esnext",
        },
    }),
});
