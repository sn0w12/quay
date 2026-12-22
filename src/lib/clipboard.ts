const CLEAR_DELAY_MS = 30_000;
let clearTimer: ReturnType<typeof setTimeout> | undefined;

export async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        return false;
    }
    if (clearTimer) clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
        clearTimer = undefined;
        void (async () => {
            try {
                const current = await navigator.clipboard.readText();
                if (current === text) await navigator.clipboard.writeText("");
            } catch {
                // Clipboard read is unavailable in this context.
            }
        })();
    }, CLEAR_DELAY_MS);
    return true;
}
