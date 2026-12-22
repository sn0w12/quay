import { Lock, LogOut, RefreshCw, TriangleAlert } from "lucide";
import { Show, createSignal, onCleanup } from "solid-js";

import { GENERATOR_HISTORY_TTL_MS } from "@/lib/generator";
import {
    loadGeneratorHistory,
    loadGeneratorHistoryRetention,
    saveGeneratorHistoryRetention,
} from "@/lib/generatorStore";
import { sendVaultRequest } from "@/lib/messages";
import { Alert, AlertDescription, AlertTitle } from "@/ui/components/alert";
import {
    AlertDialog,
    AlertDialogBackdrop,
    AlertDialogContent,
    AlertDialogTitle,
} from "@/ui/components/alert-dialog";
import { Button } from "@/ui/components/button";
import { Card } from "@/ui/components/card";
import { Icon } from "@/ui/components/icon";
import { SelectField, type SelectOption } from "@/ui/components/select";
import { Spinner } from "@/ui/components/spinner";
import { CopyButton } from "@/ui/copy-button";

import { errorMessage, PAGE_WRAPPER, type VaultData } from "./shared";

const LOCK_OPTIONS: SelectOption[] = [
    { value: "1", label: "1 minute" },
    { value: "5", label: "5 minutes" },
    { value: "15", label: "15 minutes" },
    { value: "30", label: "30 minutes" },
    { value: "60", label: "1 hour" },
    { value: "0", label: "Never" },
];

const HOUR_MS = 60 * 60 * 1000;

const HISTORY_RETENTION_OPTIONS: SelectOption[] = [
    { value: String(HOUR_MS), label: "1 hour" },
    { value: String(12 * HOUR_MS), label: "12 hours" },
    { value: String(24 * HOUR_MS), label: "1 day" },
    { value: String(3 * 24 * HOUR_MS), label: "3 days" },
    { value: String(7 * 24 * HOUR_MS), label: "7 days" },
    { value: String(GENERATOR_HISTORY_TTL_MS), label: "14 days" },
    { value: String(30 * 24 * HOUR_MS), label: "30 days" },
    { value: "0", label: "Never" },
];

interface SettingsPanelProps {
    data: VaultData;
    lockTimeoutMinutes: number;
    onVault: (data: VaultData) => void;
    onLockTimeoutChange: (minutes: number) => void;
    onLock: () => void;
    onLogout: () => void;
}

export function SettingsPanel(props: SettingsPanelProps) {
    const [syncError, setSyncError] = createSignal<string | null>(null);
    const [syncing, setSyncing] = createSignal(false);
    const [settingsError, setSettingsError] = createSignal<string | null>(null);
    const [signOutOpen, setSignOutOpen] = createSignal(false);
    const [signOutError, setSignOutError] = createSignal<string | null>(null);
    const [historyRetentionMs, setHistoryRetentionMs] = createSignal(
        GENERATOR_HISTORY_TTL_MS
    );
    const [historySettingsError, setHistorySettingsError] = createSignal<
        string | null
    >(null);
    let disposed = false;

    onCleanup(() => {
        disposed = true;
    });

    void loadGeneratorHistoryRetention().then((value) => {
        if (!disposed) setHistoryRetentionMs(value);
    });

    async function syncNow() {
        if (syncing()) return;
        setSyncError(null);
        setSyncing(true);
        try {
            const data = await sendVaultRequest<VaultData>({
                type: "vault.sync",
            });
            props.onVault(data);
        } catch (caught) {
            setSyncError(errorMessage(caught));
        } finally {
            setSyncing(false);
        }
    }

    async function changeLockTimeout(value: string) {
        setSettingsError(null);
        try {
            const result = await sendVaultRequest<{
                lockTimeoutMinutes: number;
            }>({
                type: "vault.settings",
                lockTimeoutMinutes: Number(value),
            });
            props.onLockTimeoutChange(result.lockTimeoutMinutes);
        } catch (caught) {
            setSettingsError(errorMessage(caught));
        }
    }

    async function changeHistoryRetention(value: string) {
        const next = Number(value);
        setHistorySettingsError(null);
        try {
            await saveGeneratorHistoryRetention(next);
            if (!disposed) setHistoryRetentionMs(next);
            void loadGeneratorHistory();
        } catch (caught) {
            setHistorySettingsError(errorMessage(caught));
        }
    }

    async function signOut() {
        setSignOutError(null);
        try {
            await sendVaultRequest({ type: "vault.logout" });
            setSignOutOpen(false);
            props.onLogout();
        } catch (caught) {
            setSignOutError(errorMessage(caught));
        }
    }

    return (
        <div class={PAGE_WRAPPER}>
            <Card class="divide-y px-3">
                <div class="flex items-center justify-between gap-3 py-2">
                    <span class="min-w-0 truncate text-sm font-medium">
                        {props.data.email}
                    </span>
                    <Button
                        variant="outline"
                        size="sm"
                        class="shrink-0"
                        disabled={syncing()}
                        onClick={() => void syncNow()}
                    >
                        <Show
                            when={syncing()}
                            fallback={
                                <Icon icon={RefreshCw} class="size-3.5" />
                            }
                        >
                            <Spinner class="size-3.5" />
                        </Show>
                        Sync
                    </Button>
                </div>
                <div class="flex items-center justify-between gap-3 py-2 text-xs">
                    <span class="min-w-0 truncate font-mono text-muted-foreground">
                        {props.data.serverUrl}
                    </span>
                    <CopyButton
                        value={props.data.serverUrl}
                        label="Copy server URL"
                        size="icon-sm"
                    />
                </div>
            </Card>

            <Show when={syncError()}>
                {(message) => (
                    <Alert variant="error">
                        <Icon icon={TriangleAlert} class="size-4" />
                        <AlertTitle>Sync failed</AlertTitle>
                        <AlertDescription>{message()}</AlertDescription>
                    </Alert>
                )}
            </Show>

            <div class="flex flex-col gap-1.5">
                <span class="text-xs font-medium text-muted-foreground">
                    Auto-lock
                </span>
                <SelectField
                    label="Auto-lock"
                    value={String(props.lockTimeoutMinutes)}
                    items={LOCK_OPTIONS}
                    onValueChange={(value) => void changeLockTimeout(value)}
                />
                <Show when={settingsError()}>
                    {(message) => (
                        <Alert variant="error">
                            <Icon icon={TriangleAlert} class="size-4" />
                            <AlertTitle>Could not save</AlertTitle>
                            <AlertDescription>{message()}</AlertDescription>
                        </Alert>
                    )}
                </Show>
            </div>

            <div class="flex flex-col gap-1.5">
                <span class="text-xs font-medium text-muted-foreground">
                    Generator history
                </span>
                <SelectField
                    label="Keep generated passwords for"
                    value={String(historyRetentionMs())}
                    items={HISTORY_RETENTION_OPTIONS}
                    onValueChange={(value) =>
                        void changeHistoryRetention(value)
                    }
                />
                <Show when={historySettingsError()}>
                    {(message) => (
                        <Alert variant="error">
                            <Icon icon={TriangleAlert} class="size-4" />
                            <AlertTitle>Could not save</AlertTitle>
                            <AlertDescription>{message()}</AlertDescription>
                        </Alert>
                    )}
                </Show>
            </div>

            <div class="flex flex-col gap-2">
                <Button variant="outline" class="w-full" onClick={props.onLock}>
                    <Icon icon={Lock} class="size-3.5" />
                    Lock now
                </Button>
                <Button
                    variant="destructive-outline"
                    class="w-full"
                    onClick={() => {
                        setSignOutError(null);
                        setSignOutOpen(true);
                    }}
                >
                    <Icon icon={LogOut} class="size-3.5" />
                    Sign out
                </Button>
            </div>

            <AlertDialog
                open={signOutOpen()}
                onOpenChange={(open) => {
                    if (!open) setSignOutOpen(false);
                }}
            >
                <AlertDialogBackdrop />
                <AlertDialogContent>
                    <AlertDialogTitle>Sign out?</AlertDialogTitle>
                    <Show when={signOutError()}>
                        {(message) => (
                            <Alert variant="error">
                                <Icon icon={TriangleAlert} class="size-4" />
                                <AlertTitle>Could not sign out</AlertTitle>
                                <AlertDescription>{message()}</AlertDescription>
                            </Alert>
                        )}
                    </Show>
                    <div class="flex justify-end gap-2">
                        <Button
                            variant="outline"
                            onClick={() => setSignOutOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={signOut}>
                            Sign out
                        </Button>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
