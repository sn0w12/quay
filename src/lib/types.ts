export const CipherType = {
    Login: 1,
    Card: 3,
    Identity: 4,
} as const;

export interface LoginData {
    username: string;
    password: string;
    totp: string;
    uris: string[];
}

export interface CardData {
    cardholderName: string;
    brand: string;
    number: string;
    expMonth: string;
    expYear: string;
    code: string;
}

export interface IdentityData {
    firstName: string;
    middleName: string;
    lastName: string;
    username: string;
    email: string;
    phone: string;
    company: string;
    address1: string;
    address2: string;
    address3: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
}

import type { PasskeyRecord } from "./webauthn";

export interface VaultItem {
    id: string;
    type: number;
    name: string;
    notes: string;
    favorite: boolean;
    reprompt: number;
    folderId: string | null;
    organizationId?: string | null;
    login: LoginData | null;
    card: CardData | null;
    identity: IdentityData | null;
    passkeys?: PasskeyRecord[];
}

export interface Folder {
    id: string;
    name: string;
}

export interface ItemInput {
    id?: string;
    type: number;
    name: string;
    notes?: string;
    favorite?: boolean;
    reprompt?: number;
    folderId?: string | null;
    login?: Partial<LoginData>;
    card?: Partial<CardData>;
    identity?: Partial<IdentityData>;
    passkeys?: PasskeyRecord[];
}

export interface LoginMatch {
    id: string;
    name: string;
    username: string;
    siteUrl?: string | null;
}

export interface IdentityMatch {
    id: string;
    name: string;
    email: string;
}

export interface CardMatch {
    id: string;
    name: string;
    summary: string;
}

export type RevealedSecret =
    | { kind: "login"; username: string; password: string }
    | { kind: "card"; card: CardData }
    | { kind: "identity"; identity: IdentityData };

export interface VaultSnapshot {
    items: VaultItem[];
    folders: Folder[];
    email: string;
    serverUrl: string;
    syncedAt: number;
}

export interface RawFido2Credential {
    credentialId: string;
    keyType?: string | null;
    keyAlgorithm?: string | null;
    keyCurve?: string | null;
    keyValue: string;
    rpId: string;
    userHandle?: string | null;
    userName?: string | null;
    counter?: string | null;
    rpName?: string | null;
    userDisplayName?: string | null;
    discoverable?: string | null;
    creationDate?: string | null;
}

export interface RawLogin {
    username?: string | null;
    password?: string | null;
    totp?: string | null;
    uris?: { uri: string; match?: number | null }[] | null;
    fido2Credentials?: RawFido2Credential[] | null;
}

export interface RawCard {
    cardholderName?: string | null;
    brand?: string | null;
    number?: string | null;
    expMonth?: string | null;
    expYear?: string | null;
    code?: string | null;
}

export interface RawCipher {
    id: string;
    organizationId?: string | null;
    folderId?: string | null;
    type: number;
    name: string;
    notes?: string | null;
    favorite?: boolean;
    reprompt?: number | null;
    key?: string | null;
    login?: RawLogin | null;
    card?: RawCard | null;
    identity?: Record<string, string | null | undefined> | null;
    revisionDate?: string;
    deletedDate?: string | null;
    [key: string]: unknown;
}

export interface RawFolder {
    id: string;
    name: string;
    revisionDate?: string;
}

export interface RawOrganization {
    id: string;
    name?: string;
    key?: string | null;
}

export interface RawProfile {
    id?: string;
    email?: string;
    name?: string;
    privateKey?: string | null;
    accountKeys?: {
        publicKeyEncryptionKeyPair?: {
            wrappedPrivateKey?: string | null;
        } | null;
    } | null;
    organizations?: RawOrganization[] | null;
}

export interface SyncResponse {
    profile?: RawProfile | null;
    folders?: RawFolder[] | null;
    ciphers?: RawCipher[] | null;
    [key: string]: unknown;
}
