import { beforeEach, describe, expect, it, vi } from "vitest";

import {
    detectCardKey,
    detectField,
    isPasswordUpdateContext,
    detectIdentityKey,
    fillCard,
    fillGeneratedPassword,
    fillIdentity,
    fillLogin,
    supportsConditionalWebAuthn,
} from "@/lib/fields";
import type { CardData, IdentityData } from "@/lib/types";

const identity: IdentityData = {
    firstName: "Ada",
    middleName: "",
    lastName: "Lovelace",
    username: "ada",
    email: "ada@example.com",
    phone: "+44 20 7946 0958",
    company: "Analytical Engines",
    address1: "12 St James's Square",
    address2: "Floor 2",
    address3: "",
    city: "London",
    state: "Greater London",
    postalCode: "SW1Y 4LB",
    country: "United Kingdom",
};

beforeEach(() => {
    document.body.innerHTML = "";
    Object.defineProperty(HTMLElement.prototype, "getClientRects", {
        configurable: true,
        value(this: HTMLElement) {
            return this.hidden ? [] : [{ width: 120, height: 24 }];
        },
    });
});

describe("login field detection", () => {
    it("finds username and password fields and fills them", () => {
        document.body.innerHTML = `
            <form>
                <input name="email" type="email" autocomplete="username" />
                <input name="password" type="password" autocomplete="current-password" />
                <button type="submit">Sign in</button>
            </form>
        `;
        const username = document.querySelector<HTMLInputElement>(
            'input[name="email"]'
        )!;
        const password = document.querySelector<HTMLInputElement>(
            'input[name="password"]'
        )!;

        expect(detectField(username)).toEqual({ kind: "username" });
        expect(detectField(password)).toEqual({
            kind: "password",
            newPassword: false,
        });

        const events: string[] = [];
        username.addEventListener("input", () => events.push("username-input"));
        password.addEventListener("input", () => events.push("password-input"));

        const result = fillLogin(password, "ada@example.com", "s3cret");
        expect(result).toEqual({ filledUsername: true, filledPassword: true });
        expect(username.value).toBe("ada@example.com");
        expect(password.value).toBe("s3cret");
        expect(events).toEqual(["username-input", "password-input"]);
    });

    it("detects conditional WebAuthn username fields", () => {
        document.body.innerHTML = `
            <form>
                <input name="username" autocomplete="username webauthn" />
                <input name="password" type="password" autocomplete="current-password" />
            </form>
            <input id="only" autocomplete="webauthn" />
            <input id="plain" autocomplete="username" />
        `;
        const conditional = document.querySelector<HTMLInputElement>(
            'input[name="username"]'
        )!;
        const only = document.getElementById("only") as HTMLInputElement;
        const plain = document.getElementById("plain") as HTMLInputElement;
        expect(supportsConditionalWebAuthn(conditional)).toBe(true);
        expect(supportsConditionalWebAuthn(only)).toBe(true);
        expect(supportsConditionalWebAuthn(plain)).toBe(false);
        expect(detectField(conditional)).toEqual({ kind: "username" });
        expect(detectField(only)).toEqual({ kind: "username" });
    });

    it("detects signup forms as new-password", () => {
        document.body.innerHTML = `
            <form id="signup">
                <h1>Create your account</h1>
                <input name="email" type="email" />
                <input name="password" type="password" />
                <input name="confirm" type="password" />
            </form>
        `;
        const passwords = Array.from(
            document.querySelectorAll<HTMLInputElement>(
                'input[type="password"]'
            )
        );
        expect(detectField(passwords[0])).toEqual({
            kind: "password",
            newPassword: true,
        });

        const filled = fillGeneratedPassword(
            passwords[0],
            "Really-Strong-123!"
        );
        expect(filled.username).toBe("");
        expect(passwords[0].value).toBe("Really-Strong-123!");
        expect(passwords[1].value).toBe("Really-Strong-123!");
    });

    it("uses the explicit new-password token and captures the username", () => {
        document.body.innerHTML = `
            <form>
                <input name="login" autocomplete="username" />
                <input name="new_password" type="password" autocomplete="new-password" />
            </form>
        `;
        const login = document.querySelector<HTMLInputElement>(
            'input[name="login"]'
        )!;
        const password = document.querySelector<HTMLInputElement>(
            'input[name="new_password"]'
        )!;
        expect(detectField(password)).toEqual({
            kind: "password",
            newPassword: true,
        });

        const result = fillGeneratedPassword(password, "pw");
        expect(result.username).toBe("");
        login.value = "new-user@example.com";
        expect(fillGeneratedPassword(password, "pw2").username).toBe(
            "new-user@example.com"
        );
        expect(login.value).toBe("new-user@example.com");
    });

    it("ignores fields with autocomplete off", () => {
        document.body.innerHTML = `
            <form>
                <input name="email" type="email" autocomplete="off" />
                <input name="password" type="password" autocomplete="off" />
            </form>
            <form autocomplete="off">
                <input id="inherited" name="username" />
                <input id="inherited-password" type="password" />
                <input id="override" name="username" autocomplete="username" />
            </form>
            <form>
                <input id="form-off-password" type="password" />
            </form>
        `;
        const email = document.querySelector<HTMLInputElement>(
            'input[name="email"]'
        )!;
        const password = document.querySelector<HTMLInputElement>(
            'input[name="password"]'
        )!;
        const inherited = document.getElementById(
            "inherited"
        ) as HTMLInputElement;
        const inheritedPassword = document.getElementById(
            "inherited-password"
        ) as HTMLInputElement;
        const override = document.getElementById(
            "override"
        ) as HTMLInputElement;
        const formOffPassword = document.getElementById(
            "form-off-password"
        ) as HTMLInputElement;
        expect(detectField(email)).toBeNull();
        expect(detectField(password)).toBeNull();
        expect(detectField(inherited)).toBeNull();
        expect(detectField(inheritedPassword)).toBeNull();
        expect(detectField(override)).toEqual({ kind: "username" });
        expect(detectField(formOffPassword)).toEqual({
            kind: "password",
            newPassword: false,
        });
    });

    it("ignores search and hidden inputs", () => {
        document.body.innerHTML = `
            <form>
                <input type="search" name="q" />
                <input type="hidden" name="csrf" />
                <input name="nickname" />
                <input type="password" />
            </form>
        `;
        const search = document.querySelector<HTMLInputElement>(
            'input[type="search"]'
        )!;
        const hidden = document.querySelector<HTMLInputElement>(
            'input[type="hidden"]'
        )!;
        expect(detectField(search)).toBeNull();
        expect(detectField(hidden)).toBeNull();
    });

    it("handles pages with no form element", () => {
        document.body.innerHTML = `
            <div class="login">
                <input placeholder="Username" />
                <input type="password" placeholder="Password" />
            </div>
        `;
        const username =
            document.querySelector<HTMLInputElement>("input:not([type])")!;
        const password = document.querySelector<HTMLInputElement>(
            'input[type="password"]'
        )!;
        expect(detectField(username)).toEqual({ kind: "username" });
        fillLogin(password, "bob", "hunter2");
        expect(username.value).toBe("bob");
        expect(password.value).toBe("hunter2");
    });

    it("fills a two-step username-only page", () => {
        document.body.innerHTML = `<form><input name="username" autocomplete="username" /></form>`;
        const username = document.querySelector<HTMLInputElement>("input")!;
        expect(detectField(username)).toEqual({ kind: "username" });
        const result = fillLogin(username, "ada", "secret");
        expect(result).toEqual({ filledUsername: true, filledPassword: false });
        expect(username.value).toBe("ada");
    });
});

describe("identity field detection", () => {
    it("maps autocomplete tokens and fills a form", () => {
        document.body.innerHTML = `
            <form>
                <input autocomplete="given-name" />
                <input autocomplete="family-name" />
                <input type="email" autocomplete="email" />
                <input autocomplete="tel" />
                <input autocomplete="organization" />
                <input autocomplete="address-line1" />
                <input autocomplete="address-level2" />
                <input autocomplete="postal-code" />
                <input autocomplete="country-name" />
            </form>
        `;
        const inputs = Array.from(
            document.querySelectorAll<HTMLInputElement>("input")
        );
        expect(detectField(inputs[0])).toEqual({
            kind: "identity",
            key: "firstName",
        });
        expect(detectIdentityKey(inputs[1])).toBe("lastName");

        const filled = fillIdentity(identity);
        expect(filled).toBe(9);
        expect(inputs[0].value).toBe("Ada");
        expect(inputs[1].value).toBe("Lovelace");
        expect(inputs[2].value).toBe("ada@example.com");
        expect(inputs[3].value).toBe("+44 20 7946 0958");
        expect(inputs[4].value).toBe("Analytical Engines");
        expect(inputs[5].value).toBe("12 St James's Square");
        expect(inputs[6].value).toBe("London");
        expect(inputs[7].value).toBe("SW1Y 4LB");
        expect(inputs[8].value).toBe("United Kingdom");
    });

    it("falls back to name and label heuristics", () => {
        document.body.innerHTML = `
            <form>
                <label for="fn">First name</label><input id="fn" />
                <label for="ln">Last name</label><input id="ln" />
                <input placeholder="ZIP / Postal code" />
                <input name="address[city]" />
                <input name="company_name" />
            </form>
        `;
        const inputs = Array.from(
            document.querySelectorAll<HTMLInputElement>("input")
        );
        expect(detectIdentityKey(inputs[0])).toBe("firstName");
        expect(detectIdentityKey(inputs[1])).toBe("lastName");
        expect(detectIdentityKey(inputs[2])).toBe("postalCode");
        expect(detectIdentityKey(inputs[3])).toBe("city");
        expect(detectIdentityKey(inputs[4])).toBe("company");
        expect(detectField(inputs[0])).toEqual({
            kind: "identity",
            key: "firstName",
        });
    });
});

describe("card field detection", () => {
    const card: CardData = {
        cardholderName: "Ada Lovelace",
        brand: "Visa",
        number: "4242 4242 4242 4242",
        expMonth: "04",
        expYear: "2028",
        code: "123",
    };

    it("maps card autocomplete tokens", () => {
        document.body.innerHTML = `
            <form>
                <input autocomplete="cc-name" />
                <input autocomplete="cc-number" />
                <input autocomplete="cc-exp-month" />
                <input autocomplete="cc-exp-year" />
                <input autocomplete="cc-csc" />
                <input autocomplete="cc-type" />
            </form>
            <input autocomplete="cc-exp" />
        `;
        const inputs = Array.from(
            document.querySelectorAll<HTMLInputElement>("input")
        );
        expect(inputs.map((input) => detectField(input))).toEqual([
            { kind: "card", key: "cardholderName" },
            { kind: "card", key: "number" },
            { kind: "card", key: "expMonth" },
            { kind: "card", key: "expYear" },
            { kind: "card", key: "code" },
            { kind: "card", key: "brand" },
            { kind: "card", key: "expiration" },
        ]);
    });

    it("detects labeled card fields and fills them", () => {
        document.body.innerHTML = `
            <form>
                <label for="holder">Name on card</label>
                <input id="holder" name="cardholder_name" />
                <input name="card_number" placeholder="Card number" />
                <input name="exp_month" placeholder="MM" />
                <input name="exp_year" placeholder="YYYY" />
                <input name="cvv" placeholder="CVV" />
                <input name="card_brand" placeholder="Card type" />
            </form>
        `;
        const inputs = Array.from(
            document.querySelectorAll<HTMLInputElement>("input")
        );
        expect(inputs.map((input) => detectCardKey(input))).toEqual([
            "cardholderName",
            "number",
            "expMonth",
            "expYear",
            "code",
            "brand",
        ]);
        expect(detectField(inputs[1])).toEqual({
            kind: "card",
            key: "number",
        });

        const filled = fillCard(inputs[1], card);
        expect(filled).toBe(6);
        expect(inputs[0].value).toBe("Ada Lovelace");
        expect(inputs[1].value).toBe("4242 4242 4242 4242");
        expect(inputs[2].value).toBe("04");
        expect(inputs[3].value).toBe("2028");
        expect(inputs[4].value).toBe("123");
        expect(inputs[5].value).toBe("Visa");
    });

    it("fills a combined expiration field", () => {
        document.body.innerHTML = `
            <form>
                <input autocomplete="cc-number" />
                <input placeholder="MM/YY" />
            </form>
        `;
        const number = document.querySelector<HTMLInputElement>(
            'input[autocomplete="cc-number"]'
        )!;
        const expiry =
            document.querySelector<HTMLInputElement>("input[placeholder]")!;
        expect(detectCardKey(expiry)).toBe("expiration");

        fillCard(number, card);
        expect(number.value).toBe("4242 4242 4242 4242");
        expect(expiry.value).toBe("04/2028");
    });
});

describe("fill events", () => {
    it("dispatches bubbling input and change events", () => {
        document.body.innerHTML = `<form><input type="password" /></form>`;
        const password = document.querySelector<HTMLInputElement>("input")!;
        const received = vi.fn();
        document.body.addEventListener("input", received);
        document.body.addEventListener("change", received);
        fillLogin(password, "", "pw");
        expect(received).toHaveBeenCalledTimes(2);
        expect((received.mock.calls[0][0] as Event).bubbles).toBe(true);
    });
});

describe("login vs identity disambiguation", () => {
    it("treats a lone email field as a login identifier", () => {
        document.body.innerHTML = `<form><input type="email" name="email" autocomplete="username" /><button type="button">Next</button></form>`;
        const email = document.querySelector<HTMLInputElement>("input")!;
        expect(detectField(email)).toEqual({ kind: "username" });
    });

    it("keeps email in an identity form as identity", () => {
        document.body.innerHTML = `<form><input autocomplete="given-name" /><input autocomplete="family-name" /><input type="email" autocomplete="email" /></form>`;
        const email = document.querySelector<HTMLInputElement>(
            'input[type="email"]'
        )!;
        expect(detectField(email)).toEqual({ kind: "identity", key: "email" });
    });

    it("does not treat a login form with join in its class as signup", () => {
        document.body.innerHTML = `<form class="join-form"><input type="email" name="email" /><input type="password" name="password" /></form>`;
        const password = document.querySelector<HTMLInputElement>(
            'input[type="password"]'
        )!;
        expect(detectField(password)).toEqual({
            kind: "password",
            newPassword: false,
        });
        const email = document.querySelector<HTMLInputElement>(
            'input[type="email"]'
        )!;
        expect(detectField(email)).toEqual({ kind: "username" });
    });
});

describe("Livewire-style login forms", () => {
    it("treats autocomplete=email in a password form as the login username", () => {
        document.body.innerHTML = `
            <form wire:submit="authenticate">
                <input autocomplete="email" class="input" required="" wire:loading.attr="disabled" type="email" id="ucwgc80gs0kwwg8gsw8sk0gw" name="email" placeholder="" />
                <input type="password" name="password" autocomplete="current-password" wire:model="data.password" />
            </form>`;
        const email = document.querySelector<HTMLInputElement>(
            'input[name="email"]'
        )!;
        const password = document.querySelector<HTMLInputElement>(
            'input[name="password"]'
        )!;
        expect(detectField(email)).toEqual({ kind: "username" });
        expect(detectField(password)).toEqual({
            kind: "password",
            newPassword: false,
        });
        fillLogin(email, "ada@example.com", "pw");
        expect(email.value).toBe("ada@example.com");
        expect(password.value).toBe("pw");
    });
});

describe("password change forms", () => {
    it("fills only the new password fields and detects the update context", () => {
        document.body.innerHTML = `
            <form>
                <h1>Change password</h1>
                <input type="password" autocomplete="current-password" />
                <input type="password" autocomplete="new-password" />
                <input type="password" autocomplete="new-password" />
            </form>`;
        const [current, next, confirm] = Array.from(
            document.querySelectorAll<HTMLInputElement>(
                'input[type="password"]'
            )
        );
        expect(detectField(current)).toEqual({
            kind: "password",
            newPassword: false,
        });
        expect(detectField(next)).toEqual({
            kind: "password",
            newPassword: true,
        });
        expect(isPasswordUpdateContext(next)).toBe(true);
        fillGeneratedPassword(next, "Brand-New-Password-1!");
        expect(current.value).toBe("");
        expect(next.value).toBe("Brand-New-Password-1!");
        expect(confirm.value).toBe("Brand-New-Password-1!");
    });

    it("does not flag signup or login forms as password updates", () => {
        document.body.innerHTML = `
            <form>
                <h1>Create your account</h1>
                <input name="email" type="email" />
                <input type="password" autocomplete="new-password" />
            </form>`;
        const next = document.querySelector<HTMLInputElement>(
            'input[type="password"]'
        )!;
        expect(isPasswordUpdateContext(next)).toBe(false);

        document.body.innerHTML = `
            <form>
                <h1>Sign in</h1>
                <input name="email" type="email" />
                <input type="password" autocomplete="current-password" />
            </form>`;
        const current = document.querySelector<HTMLInputElement>(
            'input[type="password"]'
        )!;
        fillGeneratedPassword(current, "x");
        expect(current.value).toBe("x");
    });
});
