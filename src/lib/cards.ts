import type { CardData } from "./types";

export function formatCardNumber(value: string): string {
    const digits = value.replace(/\D/g, "").slice(0, 19);
    return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

export function cardLast4(number: string): string {
    return number.replace(/\D/g, "").slice(-4);
}

export function maskCardNumber(number: string): string {
    const digits = number.replace(/\D/g, "");
    if (!digits) return "";
    if (digits.length <= 4) return "•".repeat(digits.length);
    return `•••• ${digits.slice(-4)}`;
}

export function maskCardCode(code: string): string {
    return code ? "•••" : "";
}

export function cardExpiration(card: CardData): string {
    const month = card.expMonth.trim();
    const year = card.expYear.trim();
    if (!month && !year) return "";
    const paddedMonth = /^\d$/.test(month) ? `0${month}` : month;
    return [paddedMonth, year].filter(Boolean).join("/");
}

export function cardSummary(card: CardData): string {
    const last4 = cardLast4(card.number);
    const summary = [card.brand.trim(), last4 ? `•••• ${last4}` : ""]
        .filter(Boolean)
        .join(" ");
    return summary || card.cardholderName.trim();
}
