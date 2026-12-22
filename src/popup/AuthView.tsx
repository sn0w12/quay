import { TriangleAlert } from "lucide";
import { Show, createSignal } from "solid-js";

import {
    RemoteError,
    sendVaultRequest,
    type TwoFactorChallenge,
} from "@/lib/messages";
import { Alert, AlertDescription, AlertTitle } from "@/ui/components/alert";
import { Button } from "@/ui/components/button";
import { Card } from "@/ui/components/card";
import { Field, FieldLabel } from "@/ui/components/field";
import { Icon } from "@/ui/components/icon";
import { Input } from "@/ui/components/input";
import { Spinner } from "@/ui/components/spinner";
import { PasswordField } from "@/ui/password-field";

import { errorMessage, hostLabel, type VaultData } from "./shared";

interface Credentials {
    serverUrl: string;
    email: string;
    password: string;
}

interface AuthViewProps {
    mode: "setup" | "locked";
    defaultServerUrl: string;
    defaultEmail: string | null;
    onUnlocked: (vault: VaultData) => void;
    onSwitchAccount: () => void;
}

export function AuthView(props: AuthViewProps) {
    const [serverUrl, setServerUrl] = createSignal(props.defaultServerUrl);
    const [email, setEmail] = createSignal(props.defaultEmail ?? "");
    const [password, setPassword] = createSignal("");
    const [busy, setBusy] = createSignal(false);
    const [error, setError] = createSignal<string | null>(null);
    const [challenge, setChallenge] = createSignal<TwoFactorChallenge | null>(
        null
    );
    const [pending, setPending] = createSignal<Credentials | null>(null);
    const [code, setCode] = createSignal("");

    async function unlock() {
        setError(null);
        setBusy(true);
        try {
            const data = await sendVaultRequest<VaultData>({
                type: "vault.unlock",
                password: password(),
            });
            setPassword("");
            props.onUnlocked(data);
        } catch (caught) {
            setError(errorMessage(caught));
        } finally {
            setBusy(false);
        }
    }

    async function login(
        credentials: Credentials,
        twoFactor?: { provider: number; token: string }
    ) {
        setError(null);
        setBusy(true);
        try {
            const data = await sendVaultRequest<VaultData>({
                type: "vault.login",
                serverUrl: credentials.serverUrl,
                email: credentials.email,
                password: credentials.password,
                twoFactor,
            });
            setPassword("");
            setCode("");
            setChallenge(null);
            setPending(null);
            props.onUnlocked(data);
        } catch (caught) {
            if (
                caught instanceof RemoteError &&
                caught.code === "two-factor-required" &&
                caught.twoFactor
            ) {
                setPending(credentials);
                setChallenge(caught.twoFactor);
                if (!caught.twoFactor.methods.includes(1)) {
                    setError(
                        "Unsupported two-factor method. Only authenticator codes work."
                    );
                }
            } else {
                setError(errorMessage(caught));
            }
        } finally {
            setBusy(false);
        }
    }

    function submitCredentials() {
        if (busy() || challenge()) return;
        if (props.mode === "locked") {
            void unlock();
            return;
        }
        void login({
            serverUrl: serverUrl(),
            email: email(),
            password: password(),
        });
    }

    function submitCode() {
        const credentials = pending();
        if (!credentials || busy()) return;
        void login(credentials, { provider: 1, token: code().trim() });
    }

    function backToCredentials() {
        setChallenge(null);
        setPending(null);
        setCode("");
        setError(null);
    }

    return (
        <div class="flex w-full flex-col gap-4 p-5">
            <Show when={props.mode === "locked" || challenge()}>
                <h1 class="text-base font-semibold tracking-tight">
                    {challenge() ? "Two-factor authentication" : "Unlock vault"}
                </h1>
            </Show>

            <Show
                when={challenge()}
                fallback={
                    <form
                        class="flex flex-col gap-3"
                        onSubmit={(event) => {
                            event.preventDefault();
                            submitCredentials();
                        }}
                    >
                        <Show when={props.mode === "locked"}>
                            <Card class="flex-row items-center justify-between gap-3 p-4">
                                <div class="flex min-w-0 flex-col leading-tight">
                                    <span class="truncate text-sm font-medium">
                                        {props.defaultEmail}
                                    </span>
                                    <span class="truncate text-xs text-muted-foreground">
                                        {hostLabel(props.defaultServerUrl)}
                                    </span>
                                </div>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={props.onSwitchAccount}
                                >
                                    Switch account
                                </Button>
                            </Card>
                        </Show>

                        <Show when={props.mode === "setup"}>
                            <Field name="serverUrl">
                                <FieldLabel>Server URL</FieldLabel>
                                <Input
                                    value={serverUrl()}
                                    onValueChange={setServerUrl}
                                    placeholder="https://vault.example.com"
                                    autocomplete="url"
                                    inputmode="url"
                                    required
                                />
                            </Field>
                            <Field name="email">
                                <FieldLabel>Email</FieldLabel>
                                <Input
                                    value={email()}
                                    onValueChange={setEmail}
                                    placeholder="you@example.com"
                                    autocomplete="username"
                                    type="email"
                                    required
                                />
                            </Field>
                        </Show>

                        <PasswordField
                            label="Master password"
                            name="password"
                            value={password()}
                            onValueChange={setPassword}
                            placeholder="Master password"
                            autoComplete="current-password"
                            required
                        />

                        <Show when={error()}>
                            {(message) => (
                                <Alert variant="error">
                                    <Icon icon={TriangleAlert} class="size-4" />
                                    <AlertTitle>Sign in failed</AlertTitle>
                                    <AlertDescription>
                                        {message()}
                                    </AlertDescription>
                                </Alert>
                            )}
                        </Show>

                        <Button type="submit" class="w-full" disabled={busy()}>
                            <Show when={busy()}>
                                <Spinner class="size-4" />
                            </Show>
                            {props.mode === "locked"
                                ? "Unlock"
                                : "Connect and unlock"}
                        </Button>
                    </form>
                }
            >
                <form
                    class="flex flex-col gap-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        submitCode();
                    }}
                >
                    <Field name="code">
                        <FieldLabel>Authentication code</FieldLabel>
                        <Input
                            value={code()}
                            onValueChange={setCode}
                            placeholder="000000"
                            autocomplete="one-time-code"
                            inputmode="numeric"
                            maxlength={6}
                            required
                        />
                    </Field>

                    <Show when={error()}>
                        {(message) => (
                            <Alert variant="error">
                                <Icon icon={TriangleAlert} class="size-4" />
                                <AlertTitle>Verification failed</AlertTitle>
                                <AlertDescription>{message()}</AlertDescription>
                            </Alert>
                        )}
                    </Show>

                    <Button
                        type="submit"
                        class="w-full"
                        disabled={busy() || code().trim().length === 0}
                    >
                        <Show when={busy()}>
                            <Spinner class="size-4" />
                        </Show>
                        Verify
                    </Button>
                    <Button
                        variant="ghost"
                        class="w-full"
                        disabled={busy()}
                        onClick={backToCredentials}
                    >
                        Back
                    </Button>
                </form>
            </Show>
        </div>
    );
}
