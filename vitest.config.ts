import { fileURLToPath } from "node:url";

import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [solid()],
    resolve: {
        alias: {
            "@": fileURLToPath(new URL("./src", import.meta.url)),
        },
    },
    optimizeDeps: { exclude: ["@ui-sdk/core"] },
    test: {
        environment: "jsdom",
        setupFiles: ["./tests/setup.ts"],
    },
});
