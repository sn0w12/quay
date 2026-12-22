import { cardExpiration } from "./cards";
import type { CardData, IdentityData } from "./types";

export type IdentityKey =
    | "firstName"
    | "middleName"
    | "lastName"
    | "fullName"
    | "username"
    | "email"
    | "phone"
    | "company"
    | "address1"
    | "address2"
    | "address3"
    | "city"
    | "state"
    | "postalCode"
    | "country";

export type CardKey =
    | "cardholderName"
    | "brand"
    | "number"
    | "expMonth"
    | "expYear"
    | "expiration"
    | "code";

export type DetectedField =
    | { kind: "username" }
    | { kind: "password"; newPassword: boolean }
    | { kind: "identity"; key: IdentityKey | null }
    | { kind: "card"; key: CardKey };

const NON_FILLABLE_TYPES = new Set([
    "hidden",
    "submit",
    "button",
    "checkbox",
    "radio",
    "file",
    "image",
    "reset",
    "range",
    "color",
]);

const IDENTITY_AUTOCOMPLETE: Record<string, IdentityKey> = {
    name: "fullName",
    "given-name": "firstName",
    "additional-name": "middleName",
    "family-name": "lastName",
    email: "email",
    tel: "phone",
    organization: "company",
    "street-address": "address1",
    "address-line1": "address1",
    "address-line2": "address2",
    "address-line3": "address3",
    "address-level2": "city",
    "address-level1": "state",
    "postal-code": "postalCode",
    country: "country",
    "country-name": "country",
};

const IDENTITY_AVOID_TOKENS = new Set([
    "one-time-code",
    "cc-name",
    "cc-number",
    "cc-exp",
    "cc-exp-month",
    "cc-exp-year",
    "cc-csc",
    "cc-type",
    "bday",
    "current-password",
    "new-password",
]);

const CARD_AUTOCOMPLETE: Record<string, CardKey> = {
    "cc-name": "cardholderName",
    "cc-type": "brand",
    "cc-number": "number",
    "cc-exp-month": "expMonth",
    "cc-exp-year": "expYear",
    "cc-exp": "expiration",
    "cc-csc": "code",
};

const SIGNUP_HINT =
    /\b(sign[\s-]?up|register|registration|create[\s-]?(an?[\s-]?)?account|new[\s-]?account|reset[\s-]?password|change[\s-]?password|forgot[\s-]?password|onboarding)\b/i;

const STRONG_IDENTITY_TOKENS = new Set([
    "name",
    "given-name",
    "additional-name",
    "family-name",
    "organization",
    "street-address",
    "address-line1",
    "address-line2",
    "address-line3",
    "address-level2",
    "address-level1",
    "postal-code",
    "country",
    "country-name",
]);

export function isVisible(el: HTMLElement): boolean {
    if (el.hidden) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    const style = window.getComputedStyle(el);
    if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.visibility === "collapse"
    ) {
        return false;
    }
    return el.getClientRects().length > 0;
}

export function isFillableInput(el: Element): el is HTMLInputElement {
    if (!(el instanceof HTMLInputElement)) return false;
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    if (NON_FILLABLE_TYPES.has(type)) return false;
    if (el.disabled || el.readOnly) return false;
    return true;
}

export function autocompleteTokens(el: Element): string[] {
    const raw = el.getAttribute("autocomplete") ?? "";
    return raw
        .toLowerCase()
        .split(/\s+/)
        .map((token) => token.trim())
        .filter(Boolean);
}

export function isAutocompleteDisabled(el: HTMLInputElement): boolean {
    const tokens = autocompleteTokens(el);
    if (tokens.length > 0) return tokens.includes("off");
    const form = el.form ?? el.closest("form");
    return Boolean(form && autocompleteTokens(form).includes("off"));
}

function labelText(el: HTMLInputElement): string {
    const parts: string[] = [];
    if (el.labels) {
        for (const label of Array.from(el.labels)) {
            if (label.textContent) parts.push(label.textContent);
        }
    }
    const wrapping = el.closest("label");
    if (wrapping?.textContent) parts.push(wrapping.textContent);
    return parts.join(" ");
}

export function fieldText(el: HTMLInputElement): string {
    return [
        el.name,
        el.id,
        el.placeholder,
        el.getAttribute("aria-label") ?? "",
        el.getAttribute("title") ?? "",
        labelText(el),
    ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
}

export function detectIdentityKey(el: HTMLInputElement): IdentityKey | null {
    const tokens = autocompleteTokens(el);
    for (const token of tokens) {
        const key = IDENTITY_AUTOCOMPLETE[token];
        if (key) return key;
    }
    const text = fieldText(el).replace(/[_-]+/g, " ");
    if (!text) return null;
    if (/\b(e-?mail)\b/.test(text)) return "email";
    if (/\b(phone|telephone|tel|mobile|cell)\b/.test(text)) return "phone";
    if (
        /\b(first|given|fname|forename)[\s_-]*name\b|\bfirstname\b|\bgiven\b/.test(
            text
        )
    ) {
        return "firstName";
    }
    if (
        /\b(last|family|sur)[\s_-]*name\b|\blastname\b|\bsurname\b/.test(text)
    ) {
        return "lastName";
    }
    if (/\b(middle|additional)[\s_-]*name\b|\bmiddlename\b/.test(text)) {
        return "middleName";
    }
    if (
        /\b(company|organisation|organization|employer|business)\b/.test(text)
    ) {
        return "company";
    }
    if (
        /\b(address[\s_-]*(line[\s_-]*)?1|address1|street[\s_-]*address|street|addr1)\b/.test(
            text
        )
    ) {
        return "address1";
    }
    if (
        /\b(address[\s_-]*(line[\s_-]*)?2|address2|addr2|apt|apartment|suite|unit)\b/.test(
            text
        )
    ) {
        return "address2";
    }
    if (/\b(address[\s_-]*(line[\s_-]*)?3|address3|addr3)\b/.test(text)) {
        return "address3";
    }
    if (/\b(city|town|locality|suburb)\b/.test(text)) return "city";
    if (/\b(state|province|region|county|territory)\b/.test(text))
        return "state";
    if (/\b(zip|postal[\s_-]*code|postcode|post[\s_-]*code)\b/.test(text)) {
        return "postalCode";
    }
    if (/\b(country|nation)\b/.test(text)) return "country";
    if (/\b(full[\s_-]*name|your[\s_-]*name)\b/.test(text)) return "fullName";
    return null;
}

const CARD_CONTEXT_HINT =
    /\b(cc|card(?:[\s]?number)?|credit|cardholder|card[\s]?holder|cvv|cvc|csc|security[\s]?code)\b/;

function localCardScope(el: HTMLInputElement): ParentNode {
    return (
        el.closest("form, fieldset, [role='form'], [role='dialog'], section") ??
        el.parentElement?.parentElement ??
        el.parentElement ??
        rootOf(el)
    );
}

function hasCardContext(el: HTMLInputElement): boolean {
    const scope = localCardScope(el);
    for (const input of queryAll<HTMLInputElement>(scope, "input")) {
        const tokens = autocompleteTokens(input);
        if (tokens.some((token) => token in CARD_AUTOCOMPLETE)) return true;
        const text = fieldText(input).replace(/[_-]+/g, " ");
        if (CARD_CONTEXT_HINT.test(text)) return true;
    }
    return false;
}

function mentionsMonthAndYear(value: string): boolean {
    return /\bmm\b/.test(value) && /\byy\b/.test(value);
}

function cardholderField(text: string): boolean {
    return /\b(card[\s]?holder(?:[\s]?name)?|name[\s]?on[\s]?card|cc[\s]?name)\b/.test(
        text
    );
}

function cardNumberField(text: string): boolean {
    return /\b(card[\s]?number|credit[\s]?card[\s]?number|cc[\s]?number|ccnum|cardnum|card[\s]?num)\b/.test(
        text
    );
}

function cardCodeField(text: string): boolean {
    return /\b(cvv2?|cvc2?|csc|cid|card[\s]?(?:security|verification)[\s]?code|security[\s]?code|card[\s]?code)\b/.test(
        text
    );
}

function cardMonthField(text: string, placeholder: string): boolean {
    return (
        /\bmonth\b/.test(text) ||
        placeholder.trim() === "mm" ||
        (/\bmm\b/.test(text) && !/\byy\b/.test(text))
    );
}

function cardYearField(text: string, placeholder: string): boolean {
    const trimmed = placeholder.trim();
    return (
        /\byear\b/.test(text) ||
        trimmed === "yy" ||
        trimmed === "yyyy" ||
        (/\b(?:yy|yyyy)\b/.test(text) && !/\bmm\b/.test(text))
    );
}

function cardExpirationField(text: string, placeholder: string): boolean {
    const trimmed = placeholder.trim();
    return (
        /\b(exp(?:iry|iration)?(?:[\s]?(?:date|month|year))?|valid[\s]?(?:thru|until|to))\b/.test(
            text
        ) ||
        trimmed.startsWith("mm") ||
        trimmed.startsWith("exp")
    );
}

function cardBrandField(text: string): boolean {
    return /\b(card[\s]?(?:type|brand|issuer)|cc[\s]?type|brand)\b/.test(text);
}

export function detectCardKey(el: HTMLInputElement): CardKey | null {
    if (!isFillableInput(el)) return null;
    const tokens = autocompleteTokens(el);
    for (const token of tokens) {
        const key = CARD_AUTOCOMPLETE[token];
        if (key) return key;
    }
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    if (type !== "text" && type !== "tel" && type !== "number") return null;
    const text = fieldText(el).replace(/[_-]+/g, " ");
    if (!text) return null;
    if (cardholderField(text)) return "cardholderName";
    if (cardNumberField(text)) return "number";
    if (cardCodeField(text)) return "code";
    if (!hasCardContext(el)) return null;
    const placeholder = (el.getAttribute("placeholder") ?? "").toLowerCase();
    if (mentionsMonthAndYear(text) || mentionsMonthAndYear(placeholder)) {
        return "expiration";
    }
    if (cardMonthField(text, placeholder)) return "expMonth";
    if (cardYearField(text, placeholder)) return "expYear";
    if (cardExpirationField(text, placeholder)) return "expiration";
    if (cardBrandField(text)) return "brand";
    return null;
}

export function isUsernameLike(el: HTMLInputElement): boolean {
    const tokens = autocompleteTokens(el);
    if (tokens.some((token) => IDENTITY_AVOID_TOKENS.has(token))) return false;
    if (tokens.includes("username") || tokens.includes("email")) return true;
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    if (type === "email") return true;
    const text = fieldText(el).replace(/[_-]+/g, " ");
    return /\b(user(name)?|login|e-?mail|account|identifier|handle|uname|phone|mobile|nick(name)?)\b/.test(
        text
    );
}

function isLoginIdentifierField(el: HTMLInputElement): boolean {
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    if (!["text", "email", "tel"].includes(type)) return false;
    const tokens = autocompleteTokens(el);
    if (
        tokens.some(
            (token) =>
                STRONG_IDENTITY_TOKENS.has(token) ||
                IDENTITY_AVOID_TOKENS.has(token)
        )
    ) {
        return false;
    }
    return true;
}

function hasIdentityAutocomplete(el: HTMLInputElement): boolean {
    return autocompleteTokens(el).some(
        (token) => token in IDENTITY_AUTOCOMPLETE
    );
}

function isUsernameCandidate(el: HTMLInputElement): boolean {
    if (el instanceof HTMLInputElement && el.type === "password") return false;
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    if (type === "search" || type === "url") return false;
    const tokens = autocompleteTokens(el);
    if (tokens.some((token) => IDENTITY_AVOID_TOKENS.has(token))) return false;
    if (hasIdentityAutocomplete(el)) return false;
    return isUsernameLike(el);
}

export function rootOf(node: Node): Document | ShadowRoot {
    const root = node.getRootNode();
    return root instanceof ShadowRoot ? root : (node.ownerDocument ?? document);
}

function queryAll<T extends Element>(scope: ParentNode, selector: string): T[] {
    return Array.from(scope.querySelectorAll<T>(selector));
}

function visiblePasswords(scope: ParentNode): HTMLInputElement[] {
    return queryAll<HTMLInputElement>(scope, 'input[type="password"]').filter(
        (input) => isFillableInput(input) && isVisible(input)
    );
}

function localIdentityScope(el: HTMLInputElement): ParentNode {
    return (
        el.closest("form, fieldset, [role='form'], [role='dialog'], section") ??
        el.parentElement?.parentElement ??
        el.parentElement ??
        rootOf(el)
    );
}

function countIdentitySignals(
    scope: ParentNode,
    focused: HTMLInputElement
): number {
    let count = 0;
    const inputs = queryAll<HTMLInputElement>(
        scope,
        'input:not([type="password"]):not([type="hidden"])'
    );
    for (const input of inputs) {
        if (input === focused) continue;
        if (!isFillableInput(input) || !isVisible(input)) continue;
        const tokens = autocompleteTokens(input);
        if (tokens.some((token) => STRONG_IDENTITY_TOKENS.has(token))) {
            count++;
            continue;
        }
        if (
            tokens.includes("email") ||
            tokens.includes("tel") ||
            tokens.includes("username")
        ) {
            continue;
        }
        const key = detectIdentityKey(input);
        if (key && key !== "email" && key !== "phone" && key !== "username") {
            count++;
        }
    }
    return count;
}

export function getScope(el: HTMLElement): ParentNode {
    const form = el.closest("form");
    if (form) return form;
    let node: HTMLElement | null = el.parentElement;
    for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
        if (node.querySelector('input[type="password"]')) return node;
    }
    return rootOf(el);
}

function looksLikeSignup(scope: ParentNode, el: HTMLInputElement): boolean {
    const candidates: (Element | null)[] = [
        el,
        el.form,
        (scope as Element).closest?.("form, section, main, div") ?? null,
    ];
    for (const candidate of candidates) {
        if (!candidate) continue;
        const attrs = [
            candidate.getAttribute("id"),
            candidate.getAttribute("class"),
            candidate.getAttribute("name"),
            candidate.getAttribute("action"),
            candidate.getAttribute("aria-label"),
        ]
            .filter(Boolean)
            .join(" ");
        if (SIGNUP_HINT.test(attrs)) return true;
    }
    const container =
        el.form ??
        (el.closest(
            "section, main, dialog, [role='dialog']"
        ) as HTMLElement | null);
    if (container) {
        const headings = Array.from(
            container.querySelectorAll("h1, h2, h3, legend")
        ).slice(0, 3);
        for (const heading of headings) {
            if (SIGNUP_HINT.test(heading.textContent ?? "")) return true;
        }
    }
    return false;
}

export function findUsernameFields(
    scope: ParentNode,
    before?: HTMLInputElement
): HTMLInputElement[] {
    const inputs = queryAll<HTMLInputElement>(
        scope,
        'input:not([type="password"]):not([type="hidden"])'
    ).filter((input) => isFillableInput(input) && isVisible(input));
    const candidates = inputs.filter(isLoginIdentifierField);
    const hinted = candidates.filter((input) => isUsernameLike(input));
    if (hinted.length > 0) return hinted;
    if (before) {
        const preceding = candidates.filter((input) =>
            Boolean(
                input.compareDocumentPosition(before) &
                Node.DOCUMENT_POSITION_FOLLOWING
            )
        );
        if (preceding.length > 0) return [preceding[0]];
    }
    if (candidates.length === 1) return candidates;
    return [];
}

export function supportsConditionalWebAuthn(el: Element): boolean {
    return autocompleteTokens(el).includes("webauthn");
}

function detectPasswordField(el: HTMLInputElement): DetectedField {
    const scope = getScope(el);
    const passwords = visiblePasswords(scope);
    const tokens = autocompleteTokens(el);
    const newPassword =
        tokens.includes("new-password") ||
        (tokens.includes("current-password") ? false : passwords.length >= 2) ||
        (tokens.includes("current-password")
            ? false
            : looksLikeSignup(scope, el));
    return { kind: "password", newPassword };
}

function detectIdentityField(
    el: HTMLInputElement,
    identityKey: IdentityKey,
    tokens: string[]
): DetectedField {
    const weakIdentifier =
        identityKey === "email" ||
        identityKey === "phone" ||
        identityKey === "username";
    const explicitIdentity = tokens.some((token) =>
        STRONG_IDENTITY_TOKENS.has(token)
    );
    if (
        weakIdentifier &&
        !explicitIdentity &&
        isUsernameLike(el) &&
        countIdentitySignals(localIdentityScope(el), el) === 0
    ) {
        return { kind: "username" };
    }
    return { kind: "identity", key: identityKey };
}

function detectNonPasswordField(el: HTMLInputElement): DetectedField | null {
    if (supportsConditionalWebAuthn(el)) return { kind: "username" };
    const scope = getScope(el);
    const passwords = visiblePasswords(scope);
    if (passwords.length > 0) {
        const signup =
            passwords.some((input) =>
                autocompleteTokens(input).includes("new-password")
            ) ||
            passwords.length >= 2 ||
            looksLikeSignup(scope, passwords[0]);
        if (signup) return null;
        return isLoginIdentifierField(el) ? { kind: "username" } : null;
    }
    const cardKey = detectCardKey(el);
    if (cardKey) return { kind: "card", key: cardKey };
    const tokens = autocompleteTokens(el);
    if (tokens.some((token) => IDENTITY_AVOID_TOKENS.has(token))) return null;
    const identityKey = detectIdentityKey(el);
    if (identityKey) return detectIdentityField(el, identityKey, tokens);
    if (isUsernameCandidate(el)) return { kind: "username" };
    return null;
}

export function detectField(el: Element): DetectedField | null {
    if (!(el instanceof HTMLInputElement)) return null;
    if (!isFillableInput(el) || !isVisible(el)) return null;
    if (isAutocompleteDisabled(el)) return null;
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    if (type === "password") return detectPasswordField(el);
    return detectNonPasswordField(el);
}

export function fillInputValue(el: HTMLInputElement, value: string): void {
    el.focus({ preventScroll: true });
    const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
    )?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
    el.dispatchEvent(
        new InputEvent("input", {
            bubbles: true,
            composed: true,
            inputType: "insertText",
            data: value,
        })
    );
    el.dispatchEvent(new Event("change", { bubbles: true }));
}

export interface LoginFillResult {
    filledUsername: boolean;
    filledPassword: boolean;
}

export function fillLogin(
    focused: HTMLInputElement,
    username: string,
    password: string
): LoginFillResult {
    const scope = getScope(focused);
    const passwords = visiblePasswords(scope);
    const usernames = findUsernameFields(scope, passwords[0]);
    const result: LoginFillResult = {
        filledUsername: false,
        filledPassword: false,
    };
    const usernameTarget = usernames.includes(focused) ? focused : usernames[0];
    if (usernameTarget && username) {
        fillInputValue(usernameTarget, username);
        result.filledUsername = true;
    }
    const passwordTarget = passwords.includes(focused)
        ? focused
        : (passwords.find((input) =>
              autocompleteTokens(input).includes("current-password")
          ) ?? passwords[0]);
    if (passwordTarget && password) {
        fillInputValue(passwordTarget, password);
        result.filledPassword = true;
    }
    return result;
}

function generatedPasswordTargets(
    passwords: HTMLInputElement[],
    focused: HTMLInputElement
): HTMLInputElement[] {
    if (passwords.length === 0) return [focused];
    const hasCurrent = passwords.some((input) =>
        autocompleteTokens(input).includes("current-password")
    );
    if (hasCurrent) {
        const others = passwords.filter(
            (input) => !autocompleteTokens(input).includes("current-password")
        );
        return others.length > 0 ? others : [focused];
    }
    const firstNew = passwords.findIndex((input) =>
        autocompleteTokens(input).includes("new-password")
    );
    if (firstNew > 0) return passwords.slice(firstNew);
    return passwords;
}

export function fillGeneratedPassword(
    focused: HTMLInputElement,
    password: string
): { username: string; usernameField: HTMLInputElement | null } {
    const scope = getScope(focused);
    const passwords = visiblePasswords(scope);
    const targets = generatedPasswordTargets(passwords, focused);
    for (const target of targets) {
        fillInputValue(target, password);
    }
    const usernames = findUsernameFields(scope, targets[0]);
    const usernameField = usernames[0] ?? null;
    return { username: readUsername(usernameField), usernameField };
}

const PASSWORD_CHANGE_HINT =
    /\b(change|reset|update|forgot|recover|new)[\s/_-]*password\b/i;

function looksLikePasswordChange(
    scope: ParentNode,
    el: HTMLInputElement
): boolean {
    const locationText = `${window.location.pathname} ${window.location.search}`;
    if (PASSWORD_CHANGE_HINT.test(locationText)) return true;
    const candidates: (Element | null)[] = [
        el,
        el.form,
        (scope as Element).closest?.("form, section, main, dialog, div") ??
            null,
    ];
    for (const candidate of candidates) {
        if (!candidate) continue;
        const attrs = [
            candidate.getAttribute("id"),
            candidate.getAttribute("class"),
            candidate.getAttribute("name"),
            candidate.getAttribute("action"),
            candidate.getAttribute("aria-label"),
        ]
            .filter(Boolean)
            .join(" ");
        if (PASSWORD_CHANGE_HINT.test(attrs)) return true;
    }
    const container =
        el.form ??
        (el.closest(
            "section, main, dialog, [role='dialog']"
        ) as HTMLElement | null);
    if (container) {
        const headings = Array.from(
            container.querySelectorAll("h1, h2, h3, legend")
        ).slice(0, 3);
        for (const heading of headings) {
            if (PASSWORD_CHANGE_HINT.test(heading.textContent ?? "")) {
                return true;
            }
        }
    }
    return false;
}

export function isPasswordUpdateContext(el: HTMLInputElement): boolean {
    const scope = getScope(el);
    const passwords = visiblePasswords(scope);
    if (
        passwords.some((input) =>
            autocompleteTokens(input).includes("current-password")
        )
    ) {
        return true;
    }
    return looksLikePasswordChange(scope, el);
}

function readUsername(field: HTMLInputElement | null): string {
    return field?.value?.trim() ?? "";
}

export function currentUsername(
    scope: ParentNode,
    focused: HTMLInputElement
): string {
    const passwords = visiblePasswords(scope);
    const usernames = findUsernameFields(scope, passwords[0] ?? focused);
    return readUsername(usernames[0] ?? null);
}

export function collectInputs(root: ParentNode): HTMLInputElement[] {
    const found: HTMLInputElement[] = [];
    const visit = (node: ParentNode) => {
        for (const input of Array.from(node.querySelectorAll("input"))) {
            if (input instanceof HTMLInputElement) found.push(input);
            if (input.shadowRoot) visit(input.shadowRoot);
        }
        for (const element of Array.from(node.querySelectorAll("*"))) {
            if (element.shadowRoot) visit(element.shadowRoot);
        }
    };
    visit(root);
    return found;
}

function identityValue(identity: IdentityData, key: IdentityKey): string {
    if (key === "fullName") {
        return [identity.firstName, identity.middleName, identity.lastName]
            .filter(Boolean)
            .join(" ");
    }
    return identity[key] ?? "";
}

export function fillIdentity(
    identity: IdentityData,
    focused?: HTMLInputElement
): number {
    const scope = focused ? getScope(focused) : document;
    let filled = 0;
    for (const input of collectInputs(scope)) {
        if (!isFillableInput(input) || !isVisible(input)) continue;
        if ((input.getAttribute("type") ?? "").toLowerCase() === "password")
            continue;
        const key = detectIdentityKey(input);
        if (!key) continue;
        const value = identityValue(identity, key);
        if (!value) continue;
        fillInputValue(input, value);
        filled++;
    }
    return filled;
}

export function fillCard(focused: HTMLInputElement, card: CardData): number {
    const scope = getScope(focused);
    const values: Record<CardKey, string> = {
        cardholderName: card.cardholderName,
        brand: card.brand,
        number: card.number,
        expMonth: card.expMonth,
        expYear: card.expYear,
        expiration: cardExpiration(card),
        code: card.code,
    };
    let filled = 0;
    for (const input of queryAll<HTMLInputElement>(scope, "input")) {
        if (!isFillableInput(input) || !isVisible(input)) continue;
        const key = detectCardKey(input);
        if (!key) continue;
        const value = values[key];
        if (!value) continue;
        fillInputValue(input, value);
        filled++;
    }
    return filled;
}
