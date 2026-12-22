import { defineContentScript } from "wxt/utils/define-content-script";

import { installWebAuthnShim } from "@/content/webauthnShim";

export default defineContentScript({
    matches: ["<all_urls>"],
    allFrames: true,
    runAt: "document_start",
    world: "MAIN",
    main() {
        installWebAuthnShim();
    },
});
