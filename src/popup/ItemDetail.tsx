import { Pencil, Trash2, TriangleAlert } from "lucide";
import { For, Show, createMemo, createSignal } from "solid-js";

import { cardExpiration, maskCardCode, maskCardNumber } from "@/lib/cards";
import { sendVaultRequest } from "@/lib/messages";
import {
    CipherType,
    type Folder as VaultFolder,
    type VaultItem,
} from "@/lib/types";
import type { PasskeyRecord } from "@/lib/webauthn";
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
import { CopyButton } from "@/ui/copy-button";
import { Favicon } from "@/ui/favicon";

import {
    errorMessage,
    identityAddress,
    identityFullName,
    itemSiteUrl,
    openInTab,
    PAGE_WRAPPER,
    websiteHref,
    websiteLabel,
    type VaultData,
} from "./shared";

interface DetailRow {
    label: string;
    value: string;
}

function formatPasskeyDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return `Created ${date.toLocaleDateString()}`;
}

interface ItemDetailProps {
    item: VaultItem;
    folders: VaultFolder[];
    onBack: () => void;
    onEdit: () => void;
    onChanged: (data: VaultData) => void;
}

export function ItemDetail(props: ItemDetailProps) {
    const [showPassword, setShowPassword] = createSignal(false);
    const [showCardNumber, setShowCardNumber] = createSignal(false);
    const [showCardCode, setShowCardCode] = createSignal(false);
    const [deleteOpen, setDeleteOpen] = createSignal(false);
    const [deleteError, setDeleteError] = createSignal<string | null>(null);
    const [deletePasskey, setDeletePasskey] =
        createSignal<PasskeyRecord | null>(null);
    const [passkeyDeleting, setPasskeyDeleting] = createSignal(false);
    const [passkeyError, setPasskeyError] = createSignal<string | null>(null);

    const passkeys = createMemo<PasskeyRecord[]>(() =>
        props.item.type === CipherType.Login ? (props.item.passkeys ?? []) : []
    );

    const folderName = createMemo(
        () =>
            props.folders.find((folder) => folder.id === props.item.folderId)
                ?.name ?? null
    );

    const uris = createMemo(() =>
        props.item.type === CipherType.Login
            ? (props.item.login?.uris ?? [])
            : []
    );

    const card = createMemo(() =>
        props.item.type === CipherType.Card ? props.item.card : null
    );

    const rows = createMemo<DetailRow[]>(() => {
        const item = props.item;
        if (item.type === CipherType.Login && item.login) {
            const list: DetailRow[] = [];
            if (item.login.username) {
                list.push({ label: "Username", value: item.login.username });
            }
            if (item.notes) list.push({ label: "Notes", value: item.notes });
            return list;
        }
        if (item.type === CipherType.Card && item.card) {
            const card = item.card;
            const candidates: DetailRow[] = [
                { label: "Cardholder name", value: card.cardholderName },
                { label: "Brand", value: card.brand },
                { label: "Expiration", value: cardExpiration(card) },
                { label: "Notes", value: item.notes },
            ];
            return candidates.filter((row) => row.value.trim().length > 0);
        }
        if (item.type === CipherType.Identity && item.identity) {
            const identity = item.identity;
            const candidates: DetailRow[] = [
                { label: "Name", value: identityFullName(item) },
                { label: "Email", value: identity.email },
                { label: "Phone", value: identity.phone },
                { label: "Company", value: identity.company },
                { label: "Username", value: identity.username },
                { label: "Address", value: identityAddress(item) },
                { label: "Notes", value: item.notes },
            ];
            return candidates.filter((row) => row.value.trim().length > 0);
        }
        return item.notes ? [{ label: "Notes", value: item.notes }] : [];
    });

    const hasPassword = () =>
        props.item.type === CipherType.Login &&
        Boolean(props.item.login?.password);

    async function deleteSelectedPasskey() {
        const passkey = deletePasskey();
        if (!passkey || passkeyDeleting()) return;
        setPasskeyDeleting(true);
        setPasskeyError(null);
        try {
            const data = await sendVaultRequest<VaultData>({
                type: "vault.deletePasskey",
                id: props.item.id,
                credentialId: passkey.credentialId,
            });
            setPasskeyDeleting(false);
            setDeletePasskey(null);
            props.onChanged(data);
        } catch (caught) {
            setPasskeyDeleting(false);
            setPasskeyError(errorMessage(caught));
        }
    }

    async function deleteItem() {
        setDeleteError(null);
        try {
            const data = await sendVaultRequest<VaultData>({
                type: "vault.deleteItem",
                id: props.item.id,
            });
            setDeleteOpen(false);
            props.onChanged(data);
            props.onBack();
        } catch (caught) {
            setDeleteError(errorMessage(caught));
        }
    }

    return (
        <div class={PAGE_WRAPPER}>
            <div class="flex justify-between gap-1">
                <div class="flex items-center gap-1.5">
                    <Favicon
                        siteUrl={itemSiteUrl(props.item)}
                        name={props.item.name}
                        class="size-6"
                    />
                    <div class="flex min-w-0 flex-col">
                        <h2 class="text-base leading-tight font-semibold break-words">
                            {props.item.name}
                        </h2>
                        <Show when={folderName()}>
                            {(name) => (
                                <span class="text-xs text-muted-foreground">
                                    {name()}
                                </span>
                            )}
                        </Show>
                    </div>
                </div>
                <div class="flex items-center gap-1">
                    <Button
                        variant="outline"
                        onClick={props.onEdit}
                        aria-label="Edit Item"
                    >
                        <Icon icon={Pencil} class="size-3.5" />
                    </Button>
                    <Button
                        variant="destructive"
                        size="icon"
                        aria-label="Delete item"
                        onClick={() => {
                            setDeleteError(null);
                            setDeleteOpen(true);
                        }}
                    >
                        <Icon icon={Trash2} class="size-3.5" />
                    </Button>
                </div>
            </div>

            <Card class="divide-y px-3">
                <Show when={hasPassword()}>
                    <div class="flex items-center justify-between gap-2 py-2">
                        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span class="text-xs text-muted-foreground">
                                Password
                            </span>
                            <span
                                class="font-mono text-sm break-all"
                                data-slot="password-value"
                            >
                                {showPassword()
                                    ? props.item.login?.password
                                    : "•".repeat(
                                          Math.min(
                                              24,
                                              props.item.login?.password
                                                  .length ?? 0
                                          )
                                      )}
                            </span>
                        </div>
                        <div class="flex shrink-0 items-center gap-0.5">
                            <Button
                                variant="ghost"
                                size="xs"
                                aria-label={
                                    showPassword()
                                        ? "Hide password"
                                        : "Show password"
                                }
                                onClick={() =>
                                    setShowPassword((visible) => !visible)
                                }
                            >
                                {showPassword() ? "Hide" : "Show"}
                            </Button>
                            <CopyButton
                                value={props.item.login?.password ?? ""}
                                label="Copy password"
                            />
                        </div>
                    </div>
                </Show>

                <Show when={card()?.number}>
                    {(number) => (
                        <div class="flex items-center justify-between gap-2 py-2">
                            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span class="text-xs text-muted-foreground">
                                    Card number
                                </span>
                                <span
                                    class="font-mono text-sm break-all"
                                    data-slot="card-number-value"
                                >
                                    {showCardNumber()
                                        ? number()
                                        : maskCardNumber(number())}
                                </span>
                            </div>
                            <div class="flex shrink-0 items-center gap-0.5">
                                <Button
                                    variant="ghost"
                                    size="xs"
                                    aria-label={
                                        showCardNumber()
                                            ? "Hide card number"
                                            : "Show card number"
                                    }
                                    onClick={() =>
                                        setShowCardNumber((visible) => !visible)
                                    }
                                >
                                    {showCardNumber() ? "Hide" : "Show"}
                                </Button>
                                <CopyButton
                                    value={number()}
                                    label="Copy card number"
                                />
                            </div>
                        </div>
                    )}
                </Show>

                <Show when={card()?.code}>
                    {(code) => (
                        <div class="flex items-center justify-between gap-2 py-2">
                            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span class="text-xs text-muted-foreground">
                                    Security code
                                </span>
                                <span
                                    class="font-mono text-sm break-all"
                                    data-slot="card-code-value"
                                >
                                    {showCardCode()
                                        ? code()
                                        : maskCardCode(code())}
                                </span>
                            </div>
                            <div class="flex shrink-0 items-center gap-0.5">
                                <Button
                                    variant="ghost"
                                    size="xs"
                                    aria-label={
                                        showCardCode()
                                            ? "Hide security code"
                                            : "Show security code"
                                    }
                                    onClick={() =>
                                        setShowCardCode((visible) => !visible)
                                    }
                                >
                                    {showCardCode() ? "Hide" : "Show"}
                                </Button>
                                <CopyButton
                                    value={code()}
                                    label="Copy security code"
                                />
                            </div>
                        </div>
                    )}
                </Show>

                <Show when={uris().length > 0}>
                    <div class="flex flex-col py-2">
                        <span class="text-xs text-muted-foreground">
                            Website
                        </span>
                        <For each={uris()}>
                            {(uri) => (
                                <div class="flex items-center justify-between gap-2">
                                    <Button
                                        type="button"
                                        variant="link"
                                        class="h-auto min-w-0 shrink justify-start p-0 text-sm font-normal"
                                        title={websiteHref(uri)}
                                        onClick={() =>
                                            openInTab(websiteHref(uri))
                                        }
                                    >
                                        <span class="truncate">
                                            {websiteLabel(uri)}
                                        </span>
                                    </Button>
                                </div>
                            )}
                        </For>
                    </div>
                </Show>

                <Show when={passkeys().length > 0}>
                    <div class="flex flex-col py-2" data-slot="passkeys">
                        <span class="text-xs text-muted-foreground">
                            Passkeys
                        </span>
                        <For each={passkeys()}>
                            {(passkey) => {
                                const label = () =>
                                    passkey.rpName || passkey.rpId;
                                const detail = () =>
                                    [
                                        label(),
                                        formatPasskeyDate(passkey.creationDate),
                                        passkey.discoverable
                                            ? "Discoverable"
                                            : "Device-bound",
                                    ]
                                        .filter(Boolean)
                                        .join(" · ");
                                return (
                                    <div
                                        class="flex items-center gap-2"
                                        data-slot="passkey-row"
                                    >
                                        <div class="flex min-w-0 flex-1 flex-col">
                                            <span
                                                class="truncate text-xs"
                                                data-slot="passkey-meta"
                                            >
                                                {detail()}
                                            </span>
                                        </div>
                                        <Button
                                            variant="ghost"
                                            size="icon-xs"
                                            aria-label={`Delete passkey for ${label()}`}
                                            onClick={() => {
                                                setPasskeyError(null);
                                                setDeletePasskey(passkey);
                                            }}
                                        >
                                            <Icon
                                                icon={Trash2}
                                                class="size-3.5"
                                            />
                                        </Button>
                                    </div>
                                );
                            }}
                        </For>
                    </div>
                </Show>

                <For each={rows()}>
                    {(row) => (
                        <div class="flex items-center justify-between gap-2 py-2">
                            <div class="flex min-w-0 flex-col gap-0.5">
                                <span class="text-xs text-muted-foreground">
                                    {row.label}
                                </span>
                                <span class="text-sm break-words whitespace-pre-wrap">
                                    {row.value}
                                </span>
                            </div>
                            <CopyButton
                                value={row.value}
                                label={`Copy ${row.label.toLowerCase()}`}
                            />
                        </div>
                    )}
                </For>
            </Card>

            <AlertDialog
                open={deleteOpen()}
                onOpenChange={(open) => {
                    if (!open) setDeleteOpen(false);
                }}
            >
                <AlertDialogBackdrop />
                <AlertDialogContent>
                    <AlertDialogTitle>Delete this item?</AlertDialogTitle>
                    <Show when={deleteError()}>
                        {(message) => (
                            <Alert variant="error">
                                <Icon icon={TriangleAlert} class="size-4" />
                                <AlertTitle>Could not delete</AlertTitle>
                                <AlertDescription>{message()}</AlertDescription>
                            </Alert>
                        )}
                    </Show>
                    <div class="flex justify-end gap-2">
                        <Button
                            variant="outline"
                            onClick={() => setDeleteOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={deleteItem}>
                            Delete
                        </Button>
                    </div>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog
                open={Boolean(deletePasskey())}
                onOpenChange={(open) => {
                    if (!open && !passkeyDeleting()) {
                        setDeletePasskey(null);
                        setPasskeyError(null);
                    }
                }}
            >
                <AlertDialogBackdrop />
                <AlertDialogContent>
                    <AlertDialogTitle>Delete this passkey?</AlertDialogTitle>
                    <Show when={deletePasskey()}>
                        {(passkey) => (
                            <p class="text-xs break-all text-muted-foreground">
                                {passkey().rpName || passkey().rpId}
                                <Show when={passkey().userName}>
                                    {` · ${passkey().userName}`}
                                </Show>
                            </p>
                        )}
                    </Show>
                    <Show when={passkeyError()}>
                        {(message) => (
                            <Alert variant="error">
                                <Icon icon={TriangleAlert} class="size-4" />
                                <AlertTitle>Could not delete</AlertTitle>
                                <AlertDescription>{message()}</AlertDescription>
                            </Alert>
                        )}
                    </Show>
                    <div class="flex justify-end gap-2">
                        <Button
                            variant="outline"
                            disabled={passkeyDeleting()}
                            onClick={() => {
                                setDeletePasskey(null);
                                setPasskeyError(null);
                            }}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="destructive"
                            disabled={passkeyDeleting()}
                            onClick={() => void deleteSelectedPasskey()}
                        >
                            Delete
                        </Button>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
