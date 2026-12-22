import {
    KeyRound,
    Lock,
    RefreshCw,
    Settings,
    TriangleAlert,
    WandSparkles,
    X,
} from "lucide";
import { Show, createMemo, createSignal } from "solid-js";

import { sendVaultRequest } from "@/lib/messages";
import { CipherType, type VaultItem } from "@/lib/types";
import { Alert, AlertDescription, AlertTitle } from "@/ui/components/alert";
import { Button } from "@/ui/components/button";
import { Icon } from "@/ui/components/icon";
import {
    Tabs,
    TabsIndicator,
    TabsList,
    TabsPanel,
    TabsTab,
} from "@/ui/components/tabs";

import { GeneratorPanel } from "./Generator";
import { ItemDetail } from "./ItemDetail";
import { ItemEditor } from "./ItemEditor";
import { SettingsPanel } from "./Settings";
import { errorMessage, type VaultData } from "./shared";
import { VaultPanel } from "./VaultPanel";

type Section = "vault" | "generator" | "settings";

interface EditorState {
    item: VaultItem | null;
    type: number;
}

interface VaultAppProps {
    data: VaultData;
    lockTimeoutMinutes: number;
    onVault: (data: VaultData) => void;
    onLockTimeoutChange: (minutes: number) => void;
    onLock: () => Promise<void>;
    onLogout: () => Promise<void>;
}

export function VaultApp(props: VaultAppProps) {
    const [tab, setTab] = createSignal<Section>("vault");
    const [selectedId, setSelectedId] = createSignal<string | null>(null);
    const [query, setQuery] = createSignal("");
    const [editor, setEditor] = createSignal<EditorState | null>(null);
    const [syncError, setSyncError] = createSignal<string | null>(
        props.data.syncError ?? null
    );
    let vaultScrollTop = 0;

    const selectedItem = createMemo(
        () => props.data.items.find((item) => item.id === selectedId()) ?? null
    );

    async function syncNow() {
        setSyncError(null);
        try {
            const data = await sendVaultRequest<VaultData>({
                type: "vault.sync",
            });
            props.onVault(data);
        } catch (caught) {
            setSyncError(errorMessage(caught));
        }
    }

    function handleTabChange(value: string | null) {
        if (
            value === "vault" ||
            value === "generator" ||
            value === "settings"
        ) {
            setTab(value);
        }
    }

    return (
        <div class="flex w-full flex-col">
            <Tabs value={tab()} onValueChange={handleTabChange}>
                <div class="flex items-center gap-1 px-3 pt-3">
                    <TabsList class="min-w-0 flex-1" aria-label="Sections">
                        <TabsIndicator />
                        <TabsTab value="vault" class="flex-1">
                            <Icon icon={KeyRound} class="size-3.5" />
                            Vault
                        </TabsTab>
                        <TabsTab value="generator" class="flex-1">
                            <Icon icon={WandSparkles} class="size-3.5" />
                            Generate
                        </TabsTab>
                        <TabsTab value="settings" class="flex-1">
                            <Icon icon={Settings} class="size-3.5" />
                            Settings
                        </TabsTab>
                    </TabsList>
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Sync vault"
                        onClick={syncNow}
                    >
                        <Icon icon={RefreshCw} class="size-3.5" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Lock vault"
                        onClick={props.onLock}
                    >
                        <Icon icon={Lock} class="size-3.5" />
                    </Button>
                </div>

                <Show when={syncError()}>
                    {(message) => (
                        <div class="px-3 pt-3">
                            <Alert variant="warning">
                                <Icon icon={TriangleAlert} class="size-4" />
                                <AlertTitle>Sync failed</AlertTitle>
                                <AlertDescription>{message()}</AlertDescription>
                                <Button
                                    variant="ghost"
                                    size="icon-xs"
                                    class="absolute end-1.5 top-1.5"
                                    aria-label="Dismiss sync error"
                                    onClick={() => setSyncError(null)}
                                >
                                    <Icon icon={X} class="size-3" />
                                </Button>
                            </Alert>
                        </div>
                    )}
                </Show>

                <TabsPanel value="vault">
                    <Show
                        when={editor()}
                        fallback={
                            <Show
                                when={selectedItem()}
                                fallback={
                                    <VaultPanel
                                        items={props.data.items}
                                        query={query()}
                                        initialScrollTop={vaultScrollTop}
                                        onScrollTopChange={(top) => {
                                            vaultScrollTop = top;
                                        }}
                                        onQueryChange={setQuery}
                                        onSelect={setSelectedId}
                                        onAdd={() =>
                                            setEditor({
                                                item: null,
                                                type: CipherType.Login,
                                            })
                                        }
                                    />
                                }
                            >
                                {(item) => (
                                    <ItemDetail
                                        item={item()}
                                        folders={props.data.folders}
                                        onBack={() => setSelectedId(null)}
                                        onEdit={() =>
                                            setEditor({
                                                item: item(),
                                                type: item().type,
                                            })
                                        }
                                        onChanged={props.onVault}
                                    />
                                )}
                            </Show>
                        }
                    >
                        {(current) => (
                            <ItemEditor
                                item={current().item}
                                initialType={current().type}
                                folders={props.data.folders}
                                onClose={() => setEditor(null)}
                                onSaved={props.onVault}
                            />
                        )}
                    </Show>
                </TabsPanel>

                <TabsPanel value="generator">
                    <GeneratorPanel />
                </TabsPanel>

                <TabsPanel value="settings">
                    <SettingsPanel
                        data={props.data}
                        lockTimeoutMinutes={props.lockTimeoutMinutes}
                        onVault={props.onVault}
                        onLockTimeoutChange={props.onLockTimeoutChange}
                        onLock={() => void props.onLock()}
                        onLogout={() => void props.onLogout()}
                    />
                </TabsPanel>
            </Tabs>
        </div>
    );
}
