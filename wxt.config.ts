import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

export default defineConfig({
    srcDir: "src",
    imports: false,
    manifest: {
        name: "Vaultwarden Vault",
        short_name: "Vault",
        description:
            "Autofill logins and identities, generate passwords, and manage items in your Vaultwarden vault.",
        permissions: [
            "storage",
            "alarms",
            "scripting",
            "webRequest",
            "webRequestAuthProvider",
        ],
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
        web_accessible_resources: [
            {
                resources: ["inter-latin.woff2"],
                matches: ["<all_urls>"],
            },
        ],
    },
    vite: () => ({
        plugins: [solid(), tailwindcss()],
        optimizeDeps: { exclude: ["@ui-sdk/core"] },
        build: {
            target: "esnext",
        },
    }),
});
