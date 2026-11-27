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
 * Canonical SAMBA PET display priority:
 * 1. Galletas de Hígado Horneadas (SNK-001 / prod-fil-001) -> #1
 * 2. Alimento Seco Balanceado Horneado (ALI-001 / prod-car-001) -> #2
 * 3. Pouch Dispensador Hermético de Paseo (ACC-001 / prod-eco-001) -> #3
 * 4. Kit Completo Paseo y Nutrición Canina (KIT-001 / prod-kit-001) -> #4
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

  if (
    id === "prod-fil-001" ||
    ref === "SNK-001" ||
    handle === "galletas-de-higado-samba-pet" ||
    title.includes("galletas de hígado")
  ) {
    return 0;
  }

  if (
    id === "prod-car-001" ||
    ref === "ALI-001" ||
    handle === "alimento-seco-horneado-perros-samba-pet" ||
    title.includes("alimento seco")
  ) {
    return 1;
  }

  if (
    id === "prod-eco-001" ||
    ref === "ACC-001" ||
    handle === "pouch-dispensador-hermetico-paseo-samba-pet" ||
    title.includes("pouch dispensador")
  ) {
    return 2;
  }

  if (
    id === "prod-kit-001" ||
    ref === "KIT-001" ||
    handle === "kit-entrenamiento-y-nutricion-perros-samba-pet"
  ) {
    return 3;
  }

  return 4;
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
