import type { Accessor } from "solid-js";

import type { CardMatch, IdentityMatch, LoginMatch } from "@/lib/types";

export interface PasskeyMenuMatch {
    requestId: string;
    credentialId: string;
    cipherId: string;
    name: string;
    userName: string;
    rpName: string;
    uri: string | null;
}

export interface MenuState {
    anchor: HTMLInputElement;
    kind: "login" | "identity" | "card" | "new-password";
    matches: LoginMatch[] | IdentityMatch[] | CardMatch[];
    passkeys?: PasskeyMenuMatch[];
}

export interface SaveState {
    mode: "new" | "update";
    itemId?: string;
    name: string;
    username: string;
    password: string;
    uri: string;
    usernameField: HTMLInputElement | null;
    saving: boolean;
    saved: boolean;
    error: string | null;
}

export interface UiController {
    menu: Accessor<MenuState | null>;
    save: Accessor<SaveState | null>;
    closeMenu: () => void;
    choose: (value: string) => void;
    saveNow: () => Promise<void>;
    dismissSave: () => void;
}
