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

/**
 * Canonical VIDECOL display priority so that even when new products are added,
 * the flagship Faucet Water Filter (Purificador de Grifo VIDECOL) is ALWAYS #1 first,
 * followed by Replacement Cartridges (#2) and any other Water Filters (#3), before
 * Ecological disposable products (#4).
 */
export function getWaterFilterFirstPriorityScore(p: {
  id?: string;
  reference?: string;
  handle?: string;
  title?: string;
  businessLine?: string;
  category?: string;
  productType?: string;
}): number {
  const id = (p.id ?? "").toLowerCase();
  const ref = (p.reference ?? "").toUpperCase();
  const handle = (p.handle ?? "").toLowerCase();
  const title = (p.title ?? "").toLowerCase();
  const category = `${p.category ?? ""} ${p.productType ?? ""}`.toLowerCase();

  // 1. Flagship Purificador de Grifo VIDECOL (Tecnología Geyser Euro) -> ALWAYS #1 (Score 0)
  if (
    id === "prod-fil-001" ||
    ref === "FIL-001" ||
    handle === "quavite-chrome-pro" ||
    handle === "purificador-grifo-videcol" ||
    (title.includes("purificador") && title.includes("grifo"))
  ) {
    return 0;
  }

  // 2. Cartucho Purificador Aragon 5 Etapas -> ALWAYS #2 (Score 1)
  if (
    id === "prod-car-001" ||
    ref === "CAR-001" ||
    handle === "cartucho-aragon-multietapa" ||
    (title.includes("cartucho") && title.includes("aragon"))
  ) {
    return 1;
  }

  // 3. Any other Water Filter / Cartridge product added in the future -> Score 2 (before Ecological products)
  if (
    p.businessLine === "WATER_FILTERS" ||
    ref.startsWith("FIL-") ||
    ref.startsWith("CAR-") ||
    title.includes("filtro") ||
    title.includes("purificador") ||
    title.includes("cartucho") ||
    category.includes("filtro") ||
    category.includes("purificador") ||
    category.includes("cartucho")
  ) {
    return 2;
  }

  // 4. All other products (Ecological disposables, etc.) -> Score 3
  return 3;
}

export function sortProductsWaterFilterFirst<
  T extends {
    id?: string;
    reference?: string;
    handle?: string;
    title?: string;
    businessLine?: string;
    category?: string;
    productType?: string;
  },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const scoreA = getWaterFilterFirstPriorityScore(a);
    const scoreB = getWaterFilterFirstPriorityScore(b);
    return scoreA - scoreB;
  });
}

