import { browser } from "wxt/browser";

interface ActionPopupApi {
    openPopup?: () => Promise<void>;
}

interface BrowserActionApis {
    action?: ActionPopupApi;
    browserAction?: ActionPopupApi;
}

export function openActionPopup(): Promise<boolean> {
    const apis = browser as unknown as BrowserActionApis;
    const action =
        typeof apis.action?.openPopup === "function"
            ? apis.action
            : apis.browserAction;
    if (typeof action?.openPopup !== "function") {
        return Promise.resolve(false);
    }
    try {
        return action.openPopup().then(
            () => true,
            () => false
        );
    } catch {
        return Promise.resolve(false);
    }
}
