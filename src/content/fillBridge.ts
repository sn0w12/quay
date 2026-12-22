type FillBestHandler = () => void;

const HANDLER_KEY = "__vwFillBestHandler";

export function setFillBestHandler(handler: FillBestHandler | null): void {
    if (handler) {
        Object.defineProperty(globalThis, HANDLER_KEY, {
            value: handler,
            configurable: true,
            writable: true,
        });
        return;
    }
    if (Object.prototype.hasOwnProperty.call(globalThis, HANDLER_KEY)) {
        delete (globalThis as Record<string, unknown>)[HANDLER_KEY];
    }
}

export function invokeFillBest(): boolean {
    if (!Object.prototype.hasOwnProperty.call(globalThis, HANDLER_KEY)) {
        return false;
    }
    const handler = (globalThis as Record<string, unknown>)[HANDLER_KEY];
    if (typeof handler !== "function") return false;
    handler();
    return true;
}
