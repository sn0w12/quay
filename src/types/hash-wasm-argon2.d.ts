declare module "hash-wasm/dist/argon2.umd.min.js" {
    export function argon2id(options: {
        password: string | Uint8Array;
        salt: string | Uint8Array;
        parallelism?: number;
        iterations?: number;
        memorySize?: number;
        hashLength?: number;
        outputType?: "hex" | "binary" | "encoded";
    }): Promise<string | Uint8Array>;
}
