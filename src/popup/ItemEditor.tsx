import { TriangleAlert } from "lucide";
import { For, Show, createMemo, createSignal } from "solid-js";

import { DEFAULT_GENERATOR_OPTIONS, generatePassword } from "@/lib/generator";
import { sendVaultRequest } from "@/lib/messages";
import {
    CipherType,
    type Folder,
    type IdentityData,
    type ItemInput,
    type LoginData,
    type VaultItem,
} from "@/lib/types";
import { Alert, AlertDescription, AlertTitle } from "@/ui/components/alert";
import { Button } from "@/ui/components/button";
import { Field, FieldLabel } from "@/ui/components/field";
import { Icon } from "@/ui/components/icon";
import { Input } from "@/ui/components/input";
import { PasswordInput } from "@/ui/components/password-input";
import { SelectField, type SelectOption } from "@/ui/components/select";
import { Spinner } from "@/ui/components/spinner";
import { Tabs, TabsIndicator, TabsList, TabsTab } from "@/ui/components/tabs";
import { Textarea } from "@/ui/components/textarea";
import { LabeledSwitch } from "@/ui/labeled-switch";

import { errorMessage, PAGE_WRAPPER, type VaultData } from "./shared";

interface IdentityFieldConfig {
    key: keyof IdentityData;
    label: string;
    autocomplete: string;
    wide?: boolean;
}

const IDENTITY_FIELDS: IdentityFieldConfig[] = [
    { key: "firstName", label: "First name", autocomplete: "given-name" },
    { key: "lastName", label: "Last name", autocomplete: "family-name" },
    { key: "email", label: "Email", autocomplete: "email" },
    { key: "phone", label: "Phone", autocomplete: "tel" },
    { key: "company", label: "Company", autocomplete: "organization" },
    {
        key: "address1",
        label: "Address line 1",
        autocomplete: "address-line1",
        wide: true,
    },
    {
        key: "address2",
        label: "Address line 2",
        autocomplete: "address-line2",
        wide: true,
    },
    { key: "city", label: "City", autocomplete: "address-level2" },
    { key: "state", label: "State or region", autocomplete: "address-level1" },
    { key: "postalCode", label: "Postal code", autocomplete: "postal-code" },
    { key: "country", label: "Country", autocomplete: "country-name" },
    { key: "username", label: "Username", autocomplete: "username" },
];

function emptyIdentity(): IdentityData {
    return {
        firstName: "",
        middleName: "",
        lastName: "",
        username: "",
        email: "",
        phone: "",
        company: "",
        address1: "",
        address2: "",
        address3: "",
        city: "",
        state: "",
        postalCode: "",
        country: "",
    };
}

function initialFavorite(item: VaultItem | null): boolean {
    return item?.favorite ?? false;
}

function initialTotp(item: VaultItem | null): string {
    return item?.login?.totp ?? "";
}

interface ItemEditorProps {
    item: VaultItem | null;
    initialType: number;
    folders: Folder[];
    onClose: () => void;
    onBusyChange?: (busy: boolean) => void;
    onSaved: (data: VaultData) => void;
}

export function ItemEditor(props: ItemEditorProps) {
    const initial = props.item;
    const [type, setType] = createSignal<number>(
        initial?.type ?? props.initialType
    );
    const [name, setName] = createSignal(initial?.name ?? "");
    const [username, setUsername] = createSignal(
        initial?.login?.username ?? ""
    );
    const [password, setPassword] = createSignal(
        initial?.login?.password ?? ""
    );
    const [uris, setUris] = createSignal(
        (initial?.login?.uris ?? []).join("\n")
    );
    const [notes, setNotes] = createSignal(initial?.notes ?? "");
    const [folderId, setFolderId] = createSignal(initial?.folderId ?? "none");
    const [favorite, setFavorite] = createSignal(initialFavorite(initial));
    const [identity, setIdentity] = createSignal<IdentityData>({
        ...emptyIdentity(),
        ...initial?.identity,
    });
    const [saving, setSaving] = createSignal(false);
    const [error, setError] = createSignal<string | null>(null);

    const folderItems = createMemo<SelectOption[]>(() => [
        { value: "none", label: "No folder" },
        ...props.folders.map((folder) => ({
            value: folder.id,
            label: folder.name,
        })),
    ]);

    function updateIdentity(key: keyof IdentityData, value: string) {
        setIdentity((previous) => ({ ...previous, [key]: value }));
    }

    function cancel() {
        if (!saving()) props.onClose();
    }

    async function save() {
        setError(null);
        const itemName = name().trim();
        if (!itemName) {
            setError("Give this item a name.");
            return;
        }
        const currentType = type();
        let login: Partial<LoginData> | undefined;
        const parsedUris = uris()
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);
        if (currentType === CipherType.Login) {
            if (!username().trim() && !password() && parsedUris.length === 0) {
                setError("Add a username, password, or website.");
                return;
            }
            login = {
                username: username().trim(),
                password: password(),
                totp: initialTotp(initial),
                uris: parsedUris,
            };
        }
        const input: ItemInput = {
            id: initial?.id,
            type: currentType,
            name: itemName,
            notes: notes(),
            favorite: favorite(),
            folderId: folderId() === "none" ? null : folderId(),
            ...(currentType === CipherType.Login
                ? { login }
                : { identity: identity() }),
        };
        setSaving(true);
        props.onBusyChange?.(true);
        try {
            const data = await sendVaultRequest<VaultData>({
                type: "vault.saveItem",
                item: input,
            });
            props.onSaved(data);
            props.onClose();
        } catch (caught) {
            setError(errorMessage(caught));
        } finally {
            setSaving(false);
            props.onBusyChange?.(false);
        }
    }

    return (
        <div class={PAGE_WRAPPER}>
            <Show when={!initial}>
                <Tabs
                    value={String(type())}
                    onValueChange={(value) => {
                        if (value === String(CipherType.Login)) {
                            setType(CipherType.Login);
                        } else if (value === String(CipherType.Identity)) {
                            setType(CipherType.Identity);
                        }
                    }}
                >
                    <TabsList class="w-full" aria-label="Item type">
                        <TabsIndicator />
                        <TabsTab value="1" class="flex-1">
                            Login
                        </TabsTab>
                        <TabsTab value="4" class="flex-1">
                            Identity
                        </TabsTab>
                    </TabsList>
                </Tabs>
            </Show>

            <form
                class="flex flex-col gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    void save();
                }}
            >
                <Field name="name">
                    <FieldLabel>Name</FieldLabel>
                    <Input
                        value={name()}
                        onValueChange={setName}
                        autocomplete="off"
                        required
                    />
                </Field>

                <Show when={type() === CipherType.Login}>
                    <Field name="username">
                        <FieldLabel>Username or email</FieldLabel>
                        <Input
                            value={username()}
                            onValueChange={setUsername}
                            autocomplete="off"
                        />
                    </Field>

                    <Field name="password">
                        <div class="flex w-full items-center justify-between gap-2">
                            <FieldLabel>Password</FieldLabel>
                            <Button
                                variant="ghost"
                                size="xs"
                                class="-me-1"
                                onClick={() =>
                                    setPassword(
                                        generatePassword(
                                            DEFAULT_GENERATOR_OPTIONS
                                        )
                                    )
                                }
                            >
                                Generate
                            </Button>
                        </div>
                        <PasswordInput
                            value={password()}
                            onValueChange={setPassword}
                            name="password"
                            autoComplete="new-password"
                        />
                    </Field>

                    <Field name="uris">
                        <FieldLabel>Websites</FieldLabel>
                        <Textarea
                            value={uris()}
                            onValueChange={setUris}
                            placeholder="https://example.com"
                            rows={2}
                            class="font-mono text-xs"
                        />
                    </Field>
                </Show>

                <Show when={type() === CipherType.Identity}>
                    <div class="grid grid-cols-2 gap-x-2.5 gap-y-2">
                        <For each={IDENTITY_FIELDS}>
                            {(field) => (
                                <Field
                                    name={field.key}
                                    class={
                                        field.wide ? "col-span-2" : undefined
                                    }
                                >
                                    <FieldLabel>{field.label}</FieldLabel>
                                    <Input
                                        value={identity()[field.key]}
                                        onValueChange={(value) =>
                                            updateIdentity(field.key, value)
                                        }
                                        autocomplete={field.autocomplete}
                                    />
                                </Field>
                            )}
                        </For>
                    </div>
                </Show>

                <SelectField
                    label="Folder"
                    value={folderId()}
                    items={folderItems()}
                    onValueChange={setFolderId}
                />

                <LabeledSwitch
                    label="Favorite"
                    checked={favorite()}
                    onCheckedChange={setFavorite}
                />

                <Field name="notes">
                    <FieldLabel>Notes</FieldLabel>
                    <Textarea
                        value={notes()}
                        onValueChange={setNotes}
                        rows={2}
                    />
                </Field>

                <Show when={error()}>
                    {(message) => (
                        <Alert variant="error">
                            <Icon icon={TriangleAlert} class="size-4" />
                            <AlertTitle>Could not save item</AlertTitle>
                            <AlertDescription>{message()}</AlertDescription>
                        </Alert>
                    )}
                </Show>

                <div class="flex justify-end gap-2 pt-1">
                    <Button
                        variant="outline"
                        type="button"
                        disabled={saving()}
                        onClick={cancel}
                    >
                        Cancel
                    </Button>
                    <Button type="submit" disabled={saving()}>
                        <Show when={saving()}>
                            <Spinner class="size-4" />
                        </Show>
                        {initial ? "Save changes" : "Save item"}
                    </Button>
                </div>
            </form>
        </div>
    );
}
