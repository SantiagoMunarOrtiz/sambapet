/** Tiny className joiner (avoids an extra dependency). */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export type MoneyLike = { amount: string; currencyCode: string };

/** Server- and client-safe money formatting using Intl (defaults to es-CO for COP). */
export function formatMoney(money: MoneyLike | null | undefined, locale?: string): string {
  if (!money) return "";
  const value = Number.parseFloat(money.amount);
  const resolvedLocale = locale ?? (money.currencyCode === "COP" ? "es-CO" : "en-US");
  try {
    const formatted = new Intl.NumberFormat(resolvedLocale, {
      style: "currency",
      currency: money.currencyCode,
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: money.currencyCode === "COP" ? 0 : 2,
    }).format(value);
    return money.currencyCode === "COP" ? `${formatted} COP` : formatted;
  } catch {
    return `${money.currencyCode} ${value.toFixed(0)}`;
  }
}

/** Strip HTML for meta descriptions / JSON-LD. */
export function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function truncate(text: string, max = 160): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
