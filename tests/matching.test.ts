import { describe, expect, it } from "vitest";

import {
    bestUriScore,
    faviconUrlForUri,
    hostOfUrl,
    matchScore,
    matchScoreForUrl,
    registrableDomain,
} from "@/lib/matching";

describe("URI matching", () => {
    it("keeps hosts and non-default ports", () => {
        expect(hostOfUrl("https://login.example.co.uk/path?x=1")).toBe(
            "login.example.co.uk"
        );
        expect(hostOfUrl("http://localhost:8792/basic")).toBe("localhost:8792");
        expect(hostOfUrl("https://example.com:443/")).toBe("example.com");
        expect(hostOfUrl("chrome://extensions")).toBeNull();
        expect(hostOfUrl("not a url")).toBeNull();
    });

    it("derives favicon URLs from login URIs", () => {
        expect(faviconUrlForUri("http://localhost:8792/basic")).toBe(
            "http://localhost:8792/favicon.ico"
        );
        expect(faviconUrlForUri("github.com/login")).toBe(
            "https://github.com/favicon.ico"
        );
        expect(faviconUrlForUri("chrome://extensions")).toBeNull();
        expect(faviconUrlForUri("")).toBeNull();
    });

    it("computes registrable domains", () => {
        expect(registrableDomain("login.example.co.uk")).toBe("example.co.uk");
        expect(registrableDomain("a.b.example.com")).toBe("example.com");
        expect(registrableDomain("localhost")).toBe("localhost");
        expect(registrableDomain("localhost:8792")).toBe("localhost");
        expect(registrableDomain("127.0.0.1")).toBe("127.0.0.1");
        expect(registrableDomain("127.0.0.1:8792")).toBe("127.0.0.1");
    });

    it("scores matches by specificity", () => {
        expect(matchScore("https://example.com/login", "example.com")).toBe(3);
        expect(matchScore("https://example.com", "www.example.com")).toBe(2);
        expect(matchScore("https://www.example.com", "login.example.com")).toBe(
            1
        );
        expect(matchScore("example.com", "example.com")).toBe(3);
        expect(matchScore("https://example.com", "notexample.com")).toBe(0);
        expect(matchScore("https://github.com", "gist.github.com")).toBe(2);
        expect(matchScore("https://example.com", "example.org")).toBe(0);
        expect(matchScore("http://localhost:8792/", "localhost:8792")).toBe(3);
        expect(matchScore("http://localhost:8792/", "localhost:8791")).toBe(0);
        expect(
            bestUriScore(
                ["https://other.com", "https://example.com"],
                "example.com"
            )
        ).toBe(3);
    });

    it("treats multi-tenant suffixes as separate registrable domains", () => {
        expect(matchScore("https://victim.workers.dev", "evil.workers.dev")).toBe(
            0
        );
        expect(matchScore("https://victim.github.io", "evil.github.io")).toBe(0);
        expect(matchScore("https://victim.pages.dev", "victim.pages.dev")).toBe(
            3
        );
        expect(
            matchScore("https://victim.s3.amazonaws.com", "evil.s3.amazonaws.com")
        ).toBe(0);
        expect(matchScore("https://victim.blogspot.com", "evil.blogspot.com")).toBe(
            0
        );
        expect(matchScore("https://a.example.co.uk", "b.example.co.uk")).toBe(1);
        expect(matchScore("https://example.co.uk", "other.co.uk")).toBe(0);
        expect(registrableDomain("com")).toBe("");
        expect(registrableDomain("victim.workers.dev")).toBe(
            "victim.workers.dev"
        );
        expect(matchScore("https://workers.dev", "evil.workers.dev")).toBe(0);
    });

    it("requires the port to match for registrable-domain matches", () => {
        expect(matchScore("http://localhost:8792/", "localhost:8792")).toBe(3);
        expect(matchScore("http://localhost:8792/", "localhost:8791")).toBe(0);
        expect(matchScore("https://a.example.com:8443", "b.example.com")).toBe(0);
        expect(matchScore("https://a.example.com:8443", "b.example.com:8443")).toBe(
            1
        );
    });

    it("does not offer HTTPS credentials to plaintext HTTP pages", () => {
        expect(
            matchScoreForUrl(
                "https://example.com/login",
                "http://example.com/"
            )
        ).toBe(0);
        expect(
            matchScoreForUrl("example.com", "http://example.com/")
        ).toBe(0);
        expect(
            matchScoreForUrl("http://example.com", "https://example.com/")
        ).toBe(3);
        expect(
            matchScoreForUrl("https://example.com", "https://example.com/")
        ).toBe(3);
        expect(
            matchScoreForUrl("https://example.com", "http://127.0.0.1/")
        ).toBe(0);
    });
});
