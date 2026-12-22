export interface GeneratorOptions {
    length: number;
    lowercase: boolean;
    uppercase: boolean;
    numbers: boolean;
    symbols: boolean;
    avoidAmbiguous: boolean;
}

export const DEFAULT_GENERATOR_OPTIONS: GeneratorOptions = {
    length: 20,
    lowercase: true,
    uppercase: true,
    numbers: true,
    symbols: true,
    avoidAmbiguous: false,
};

export const GENERATOR_LIMITS = { min: 8, max: 128 } as const;

const SETS = {
    lowercase: "abcdefghijklmnopqrstuvwxyz",
    uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    numbers: "0123456789",
    symbols: "!@#$%^&*()-_=+[]{};:,.?/",
} as const;

const AMBIGUOUS = new Set("Il1O0o");

function randomIndex(max: number): number {
    if (max <= 0) throw new Error("Empty character pool");
    const limit = 256 - (256 % max);
    const bytes = new Uint8Array(1);
    for (;;) {
        crypto.getRandomValues(bytes);
        if (bytes[0] < limit) return bytes[0] % max;
    }
}

function sanitizePool(pool: string, avoidAmbiguous: boolean): string {
    if (!avoidAmbiguous) return pool;
    return [...pool].filter((char) => !AMBIGUOUS.has(char)).join("");
}

export function poolsFor(options: GeneratorOptions): string[] {
    const pools: string[] = [];
    for (const name of [
        "lowercase",
        "uppercase",
        "numbers",
        "symbols",
    ] as const) {
        if (options[name]) {
            const pool = sanitizePool(SETS[name], options.avoidAmbiguous);
            if (pool.length > 0) pools.push(pool);
        }
    }
    return pools;
}

export function normalizeGeneratorOptions(
    options: Partial<GeneratorOptions>
): GeneratorOptions {
    const merged = { ...DEFAULT_GENERATOR_OPTIONS, ...options };
    const length = Math.min(
        GENERATOR_LIMITS.max,
        Math.max(GENERATOR_LIMITS.min, Math.round(merged.length))
    );
    const normalized = {
        length,
        lowercase: merged.lowercase,
        uppercase: merged.uppercase,
        numbers: merged.numbers,
        symbols: merged.symbols,
        avoidAmbiguous: merged.avoidAmbiguous,
    };
    if (poolsFor(normalized).length === 0) normalized.lowercase = true;
    return normalized;
}

export interface GeneratorHistoryEntry {
    id: string;
    value: string;
    createdAt: number;
}

export const GENERATOR_HISTORY_LIMIT = 20;
export const GENERATOR_HISTORY_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function pruneGeneratorHistory(
    entries: GeneratorHistoryEntry[],
    now = Date.now(),
    retentionMs = GENERATOR_HISTORY_TTL_MS
): GeneratorHistoryEntry[] {
    if (retentionMs <= 0) return entries;
    return entries.filter((entry) => now - entry.createdAt < retentionMs);
}

export function pushGeneratorHistory(
    entries: GeneratorHistoryEntry[],
    value: string,
    now = Date.now(),
    id: string = crypto.randomUUID()
): GeneratorHistoryEntry[] {
    if (!value) return entries;
    return [
        { id, value, createdAt: now },
        ...entries.filter((entry) => entry.value !== value),
    ].slice(0, GENERATOR_HISTORY_LIMIT);
}

export function generatePassword(
    input: Partial<GeneratorOptions> = {}
): string {
    const options = normalizeGeneratorOptions(input);
    const pools = poolsFor(options);
    const all = pools.join("");
    const chars: string[] = [];

    for (const pool of pools) {
        if (chars.length < options.length) {
            chars.push(pool[randomIndex(pool.length)]);
        }
    }
    while (chars.length < options.length) {
        chars.push(all[randomIndex(all.length)]);
    }
    for (let i = chars.length - 1; i > 0; i--) {
        const j = randomIndex(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join("");
}

export interface PasswordStrength {
    bits: number;
    score: 0 | 1 | 2 | 3 | 4;
    label: string;
}

export function estimateStrength(
    password: string,
    options?: Partial<GeneratorOptions>
): PasswordStrength {
    let poolSize = 0;
    if (/[a-z]/.test(password)) poolSize += 26;
    if (/[A-Z]/.test(password)) poolSize += 26;
    if (/[0-9]/.test(password)) poolSize += 10;
    if (/[^a-zA-Z0-9]/.test(password)) poolSize += 32;
    if (poolSize === 0)
        poolSize = options
            ? Math.max(
                  1,
                  poolsFor(normalizeGeneratorOptions(options)).join("").length
              )
            : 26;
    const bits =
        password.length === 0 ? 0 : password.length * Math.log2(poolSize);
    let score: PasswordStrength["score"] = 0;
    if (bits >= 40) score = 1;
    if (bits >= 60) score = 2;
    if (bits >= 80) score = 3;
    if (bits >= 100) score = 4;
    const labels = ["Very weak", "Weak", "Fair", "Good", "Strong"] as const;
    return { bits, score, label: labels[score] };
}
