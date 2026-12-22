import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

import sharp from "sharp";

const INPUT = "icon.png";
const OUTPUT_DIR = "public";
const SIZES = [16, 24, 32, 48, 96, 128];

async function generateIcons() {
    if (!existsSync(INPUT)) {
        throw new Error(`Input file not found: ${INPUT}`);
    }

    await mkdir(OUTPUT_DIR, { recursive: true });

    const source = sharp(INPUT);
    for (const size of SIZES) {
        const outputPath = resolve(OUTPUT_DIR, `icon-${size}.png`);

        await source
            .clone()
            .resize(size, size, {
                fit: "contain",
                background: { r: 0, g: 0, b: 0, alpha: 0 },
            })
            .png()
            .toFile(outputPath);

        console.log(`✅ Generated: ${outputPath}`);
    }
}

generateIcons().catch((err) => {
    console.error("❌ Icon generation failed:", err);
    process.exit(1);
});
