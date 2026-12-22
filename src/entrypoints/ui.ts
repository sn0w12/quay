import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";

import { installUi } from "@/content/install";

export default defineUnlistedScript(() => {
    installUi();
});
