import { describe, expect, it } from "vitest";

import { extractIconHref } from "@/background/favicons";

describe("extractIconHref", () => {
    it("finds a rel=icon link and resolves it against the page URL", () => {
        const html = `<html><head><link rel="icon" href="/static/icon.png"></head></html>`;
        expect(extractIconHref(html, "https://example.com/login")).toBe(
            "https://example.com/static/icon.png"
        );
    });

    it("handles shortcut icon, single quotes, attribute order and protocols", () => {
        const html = `<link href='//cdn.example.com/i.ico' type="image/x-icon" rel="shortcut icon">`;
        expect(extractIconHref(html, "https://example.com/app/")).toBe(
            "https://cdn.example.com/i.ico"
        );
        expect(
            extractIconHref(
                `<link rel="icon" href="icon.png">`,
                "https://example.com/app/page"
            )
        ).toBe("https://example.com/app/icon.png");
    });

    it("prefers icon over apple-touch-icon and falls back to apple icons", () => {
        const both = `<link rel="apple-touch-icon" href="/apple.png"><link rel="icon" href="/fav.png">`;
        expect(extractIconHref(both, "https://example.com/")).toBe(
            "https://example.com/fav.png"
        );
        const apple = `<link rel="apple-touch-icon" sizes="180x180" href="/apple.png">`;
        expect(extractIconHref(apple, "https://example.com/")).toBe(
            "https://example.com/apple.png"
        );
    });

    it("skips data and javascript hrefs and returns null when nothing matches", () => {
        expect(
            extractIconHref(
                `<link rel="icon" href="data:image/png;base64,AAAA">`,
                "https://example.com/"
            )
        ).toBeNull();
        expect(
            extractIconHref(
                `<link rel="stylesheet" href="/site.css"><link rel="mask-icon" href="/m.svg">`,
                "https://example.com/"
            )
        ).toBeNull();
    });
});
