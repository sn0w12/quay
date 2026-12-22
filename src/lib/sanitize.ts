import type { VaultItem } from "./types";

export function stripPasskeyPrivateKeys(items: VaultItem[]): VaultItem[] {
    return items.map((item) =>
        item.passkeys?.length
            ? {
                  ...item,
                  passkeys: item.passkeys.map((passkey) => ({
                      ...passkey,
                      keyValue: "",
                  })),
              }
            : item
    );
}
