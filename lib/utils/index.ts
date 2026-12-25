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

/** Formats any integer COP value consistently across SSR and CSR. */
export function formatCop(amountCop: number): string {
  const rounded = Math.round(Number.isFinite(amountCop) ? amountCop : 0);
  return `$${rounded.toLocaleString("es-CO")} COP`;
}

/**
 * Deterministic UTC date formatter for SSR/CSR hydration parity (eliminates React #418).
 */
export function formatDateUtcEsCo(
  input: string | number | Date | null | undefined,
  options?: Intl.DateTimeFormatOptions,
): string {
  if (!input) return "";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);
  return new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...options,
    timeZone: "UTC",
  }).format(d);
}

/** Strip HTML for meta descriptions / JSON-LD. */
export function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function truncate(text: string, max = 160): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/* ============================================================================
 * SAMBA PET — DETERMINISTIC 8-DAY ROTATING PROMOTIONAL ENGINE
 * - 7 Days Active (604,800 s): Banner visible + live DÍAS:HORAS:MIN:SEG countdown
 * - 1 Day Pause  ( 86,400 s): Banner automatically hidden, regular prices shown
 * - Auto-restarts infinitely every 8 days (691,200 s) rotating 100% Samba Pet -5% campaigns
 * ============================================================================ */

export const SAMBA_PROMO_ACTIVE_SECONDS = 7 * 24 * 60 * 60; // 604,800 s
export const SAMBA_PROMO_PAUSE_SECONDS = 1 * 24 * 60 * 60; // 86,400 s
export const SAMBA_PROMO_TOTAL_CYCLE_SECONDS =
  SAMBA_PROMO_ACTIVE_SECONDS + SAMBA_PROMO_PAUSE_SECONDS; // 691,200 s

/** Fixed UTC anchor (2026-12-18T00:00:00.000Z) for deterministic server/client cycle calculation. */
export const SAMBA_PROMO_ANCHOR_UTC_MS = Date.UTC(2026, 11, 18, 0, 0, 0);

export interface SambaPetPromoCampaign {
  code: string;
  title: string;
  badgeLabel: string;
  discountPercent: 5;
  description: string;
}

export const SAMBA_PET_ROTATING_CAMPAIGNS: readonly SambaPetPromoCampaign[] = [
  {
    code: "NAVIDADPET5",
    title: "Promoción de Navidad Samba Pet",
    badgeLabel: "Bono Navidad -5%",
    discountPercent: 5,
    description: "5 % de descuento directo en snacks 100 % naturales y alimento horneado Samba Pet.",
  },
  {
    code: "ANIONUEVOPET5",
    title: "Especial Año Nuevo Canino",
    badgeLabel: "Bono Año Nuevo -5%",
    discountPercent: 5,
    description: "5 % de descuento especial de Año Nuevo Canino en compras al detal Samba Pet.",
  },
  {
    code: "PELUDOS5",
    title: "Semana de Consentir a tu Perro",
    badgeLabel: "Bono Peludos -5%",
    discountPercent: 5,
    description: "5 % de descuento en la Semana de Consentir a tu Perro con nutrición real Samba Pet.",
  },
  {
    code: "PREMIOS5",
    title: "Bono Snacks 100 % Naturales",
    badgeLabel: "Bono Snacks -5%",
    discountPercent: 5,
    description: "5 % de descuento en premios horneados y snacks libres de carnaza Samba Pet.",
  },
  {
    code: "SAMBAPET5",
    title: "Bono Especial Samba Pet",
    badgeLabel: "Bono Samba Pet -5%",
    discountPercent: 5,
    description: "5 % de descuento oficial Samba Pet en presentaciones individuales y packs al detal.",
  },
] as const;

export const SAMBA_PET_CAMPAIGN_CODES = new Set(
  SAMBA_PET_ROTATING_CAMPAIGNS.map((c) => c.code),
);

export interface SambaPetPromoCycleState {
  isActive: boolean;
  isPaused: boolean;
  cycleIndex: number;
  campaign: SambaPetPromoCampaign;
  elapsedInCycleSeconds: number;
  remainingActiveSeconds: number;
  remainingPauseSeconds: number;
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
  formattedCountdown: string;
  progressPercent: number;
}

export function getSambaPetPromoCycleState(
  nowMs: number = Date.now(),
): SambaPetPromoCycleState {
  const deltaSeconds = Math.floor((nowMs - SAMBA_PROMO_ANCHOR_UTC_MS) / 1000);
  const cycleIndex = Math.floor(deltaSeconds / SAMBA_PROMO_TOTAL_CYCLE_SECONDS);
  const elapsedInCycleSeconds =
    ((deltaSeconds % SAMBA_PROMO_TOTAL_CYCLE_SECONDS) +
      SAMBA_PROMO_TOTAL_CYCLE_SECONDS) %
    SAMBA_PROMO_TOTAL_CYCLE_SECONDS;

  const campaignIdx =
    ((cycleIndex % SAMBA_PET_ROTATING_CAMPAIGNS.length) +
      SAMBA_PET_ROTATING_CAMPAIGNS.length) %
    SAMBA_PET_ROTATING_CAMPAIGNS.length;
  const campaign = SAMBA_PET_ROTATING_CAMPAIGNS[campaignIdx]!;

  const isActive = elapsedInCycleSeconds < SAMBA_PROMO_ACTIVE_SECONDS;
  const remainingActiveSeconds = isActive
    ? Math.max(0, SAMBA_PROMO_ACTIVE_SECONDS - elapsedInCycleSeconds)
    : 0;
  const remainingPauseSeconds = isActive
    ? 0
    : Math.max(0, SAMBA_PROMO_TOTAL_CYCLE_SECONDS - elapsedInCycleSeconds);

  const d = Math.floor(remainingActiveSeconds / 86_400);
  const h = Math.floor((remainingActiveSeconds % 86_400) / 3_600);
  const m = Math.floor((remainingActiveSeconds % 3_600) / 60);
  const s = remainingActiveSeconds % 60;

  const days = String(d).padStart(2, "0");
  const hours = String(h).padStart(2, "0");
  const minutes = String(m).padStart(2, "0");
  const seconds = String(s).padStart(2, "0");

  return {
    isActive,
    isPaused: !isActive,
    cycleIndex,
    campaign,
    elapsedInCycleSeconds,
    remainingActiveSeconds,
    remainingPauseSeconds,
    days,
    hours,
    minutes,
    seconds,
    formattedCountdown: `${days}d : ${hours}h : ${minutes}m : ${seconds}s`,
    progressPercent: isActive
      ? Math.min(
          100,
          Math.max(
            8,
            Math.round((remainingActiveSeconds / SAMBA_PROMO_ACTIVE_SECONDS) * 100),
          ),
        )
      : 0,
  };
}

export function isWholesaleBoxVariant(variant: {
  sku?: string | null;
  title?: string | null;
  unitsPerPack?: number | null;
}): boolean {
  const sku = (variant.sku ?? "").toUpperCase();
  const title = (variant.title ?? "").toUpperCase();
  const pack = variant.unitsPerPack ?? 1;
  return pack >= 10 || /CAJA|MAYORISTA/.test(sku) || /CAJA MAYORISTA/.test(title);
}

/**
 * Single authoritative peso-exact price computation shared across:
 * Mobile Hero, ProductCard, ProductDetailInteractive, CartDrawer, and Checkout.
 */
export function calculateSambaPetBonusPrice(input: {
  basePriceCop: number;
  sku?: string | null;
  variantTitle?: string | null;
  unitsPerPack?: number | null;
  isWholesaleCustomer?: boolean;
  couponCode?: string | null;
  nowMs?: number;
}): {
  eligible: boolean;
  discountPercent: number;
  discountAmountCop: number;
  finalPriceCop: number;
  appliedCode: string | null;
  campaignTitle: string | null;
} {
  const base = Math.max(0, Math.round(input.basePriceCop || 0));
  if (base <= 0 || input.isWholesaleCustomer) {
    return {
      eligible: false,
      discountPercent: 0,
      discountAmountCop: 0,
      finalPriceCop: base,
      appliedCode: null,
      campaignTitle: null,
    };
  }

  if (
    isWholesaleBoxVariant({
      sku: input.sku,
      title: input.variantTitle,
      unitsPerPack: input.unitsPerPack,
    })
  ) {
    return {
      eligible: false,
      discountPercent: 0,
      discountAmountCop: 0,
      finalPriceCop: base,
      appliedCode: null,
      campaignTitle: null,
    };
  }

  const cycle = getSambaPetPromoCycleState(input.nowMs);
  const explicitCode = input.couponCode?.trim().toUpperCase() || null;

  if (explicitCode) {
    const matchedCampaign = SAMBA_PET_ROTATING_CAMPAIGNS.find(
      (c) => c.code === explicitCode,
    );
    if (matchedCampaign) {
      if (!cycle.isActive) {
        return {
          eligible: false,
          discountPercent: 0,
          discountAmountCop: 0,
          finalPriceCop: base,
          appliedCode: null,
          campaignTitle: null,
        };
      }
      const discountAmountCop = Math.round((base * matchedCampaign.discountPercent) / 100);
      return {
        eligible: discountAmountCop > 0,
        discountPercent: matchedCampaign.discountPercent,
        discountAmountCop,
        finalPriceCop: Math.max(0, base - discountAmountCop),
        appliedCode: matchedCampaign.code,
        campaignTitle: matchedCampaign.title,
      };
    }
  }

  if (!cycle.isActive) {
    return {
      eligible: false,
      discountPercent: 0,
      discountAmountCop: 0,
      finalPriceCop: base,
      appliedCode: null,
      campaignTitle: null,
    };
  }

  const discountAmountCop = Math.round((base * cycle.campaign.discountPercent) / 100);
  return {
    eligible: discountAmountCop > 0,
    discountPercent: cycle.campaign.discountPercent,
    discountAmountCop,
    finalPriceCop: Math.max(0, base - discountAmountCop),
    appliedCode: cycle.campaign.code,
    campaignTitle: cycle.campaign.title,
  };
}

/* ============================================================================
 * SAMBA PET — ACCENT-TOLERANT SEARCH & BIDIRECTIONAL CANINE SYNONYM ENGINE
 * ============================================================================ */

const SEARCH_CONNECTORS = new Set([
  "para",
  "de",
  "con",
  "del",
  "la",
  "las",
  "el",
  "los",
  "un",
  "una",
  "unos",
  "unas",
  "por",
  "en",
  "y",
  "o",
  "a",
  "al",
  "mi",
  "tu",
  "su",
  "sus",
  "sin",
  "que",
]);

const GENERIC_CANINE_NOUNS = new Set([
  "perro",
  "perros",
  "perrito",
  "perritos",
  "perrita",
  "perritas",
  "canino",
  "canina",
  "caninos",
  "caninas",
  "mascota",
  "mascotas",
  "peludo",
  "peludos",
  "peludito",
  "peluditos",
]);

const CANINE_SYNONYM_CLUSTERS: readonly (readonly string[])[] = [
  ["higado", "higados", "cerdo", "bovino", "viscera", "proteina"],
  ["premio", "premios", "galleta", "galletas", "snack", "snacks", "entrenamiento", "bocado", "bocados"],
  ["cachorro", "cachorros", "pequeno", "pequenos", "pequena", "pequenas", "mini", "puppy", "9mm"],
  ["comida", "alimento", "alimentos", "croqueta", "croquetas", "concentrado", "nutricion", "horneado", "seco"],
  ["pata", "patas", "colageno", "pollo", "articular", "articulaciones"],
  ["oreja", "orejas", "masticable", "masticables", "deshidratado", "deshidratada", "deshidratados", "dental", "carnaza"],
  ["caja", "cajas", "mayorista", "mayoristas", "volumen", "distribuidor", "distribuidores", "negocio", "veterinaria", "petshop"],
  ["perro", "perros", "perrito", "canino", "mascota", "peludo", "cachorro", "alimento", "galleta", "premio", "snack", "samba"],
] as const;

export function normalizeCanineSearchText(text: string): string {
  return (text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function expandCanineSearchTokens(rawQuery: string): string[][] {
  const normalized = normalizeCanineSearchText(rawQuery);
  if (!normalized) return [];

  const rawTokens = normalized.split(" ").filter(Boolean);
  const withoutConnectors = rawTokens.filter((tok) => !SEARCH_CONNECTORS.has(tok));
  const specificProductTokens = withoutConnectors.filter(
    (tok) => !GENERIC_CANINE_NOUNS.has(tok),
  );
  const activeTokens =
    specificProductTokens.length > 0
      ? specificProductTokens
      : withoutConnectors.length > 0
        ? withoutConnectors
        : rawTokens;

  return activeTokens.map((token) => {
    const expanded = new Set<string>([token]);
    for (const cluster of CANINE_SYNONYM_CLUSTERS) {
      const matchesCluster = cluster.some(
        (term) =>
          term === token ||
          (token.length >= 4 && (term.startsWith(token) || token.startsWith(term))),
      );
      if (matchesCluster) {
        for (const synonym of cluster) {
          expanded.add(synonym);
        }
      }
    }
    return Array.from(expanded);
  });
}

export function matchesCanineProductSearch(
  rawQuery: string,
  searchableHaystack: string,
): boolean {
  const normQuery = normalizeCanineSearchText(rawQuery);
  if (!normQuery) return true;

  const normHaystack = normalizeCanineSearchText(searchableHaystack);
  if (!normHaystack) return false;
  if (normHaystack.includes(normQuery)) return true;

  const tokenGroups = expandCanineSearchTokens(rawQuery);
  if (tokenGroups.length === 0) return true;

  return tokenGroups.every((alternatives) =>
    alternatives.some((candidate) => normHaystack.includes(candidate)),
  );
}

/**
 * Canonical SAMBA PET display priority:
 * 1. Galletas de Hígado Horneadas (SNK-001 / prod-fil-001) -> #1
 * 2. Alimento Seco Balanceado Horneado (ALI-001 / prod-car-001) -> #2
 * 3. Alimento Seco Cachorros y Razas Pequeñas (ALI-002 / prod-eco-001) -> #3
 * 4. Combo Nutrición Diaria y Premios (KIT-001 / prod-kit-001) -> #4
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
  const title = normalizeCanineSearchText(p.title ?? "");

  if (
    id === "prod-fil-001" ||
    ref === "SNK-001" ||
    handle === "galletas-de-higado-samba-pet" ||
    title.includes("galletas de higado")
  ) {
    return 0;
  }

  if (
    id === "prod-car-001" ||
    ref === "ALI-001" ||
    handle === "alimento-seco-horneado-perros-samba-pet" ||
    (title.includes("alimento seco") && !title.includes("cachorros"))
  ) {
    return 1;
  }

  if (
    id === "prod-eco-001" ||
    ref === "ACC-001" ||
    ref === "ALI-002" ||
    handle === "pouch-dispensador-hermetico-paseo-samba-pet" ||
    title.includes("cachorros") ||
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

/**
 * Entrega 3.5: Inventory Accounting Equation per reference and warehouse:
 *   noDisponibles = damaged + qualityControl + safetyStock (never double-counts reserved!)
 *   existencias   = disponibles + reservadas + comprometidas + noDisponibles (=== onHand)
 */
export function computeInventoryRowAccounting(lvl: {
  onHand: number;
  available: number;
  reserved: number;
  committed: number;
  damaged: number;
  qualityControl: number;
  safetyStock: number;
}) {
  const disponibles = Math.max(0, lvl.available);
  const reservadas = Math.max(0, lvl.reserved);
  const comprometidas = Math.max(0, lvl.committed);
  const noDisponibles = Math.max(0, lvl.damaged + lvl.qualityControl + lvl.safetyStock);
  const existencias = disponibles + reservadas + comprometidas + noDisponibles;
  return {
    existencias,
    disponibles,
    reservadas,
    comprometidas,
    noDisponibles,
    equationBalanced: existencias === lvl.onHand,
  };
}

/**
 * Entrega 3.5: Computes midnight (00:00:00.000) cutoffs in `America/Bogota` (UTC-05:00)
 * for `TODAY`, `LAST_7_DAYS` (today + 6 prior calendar days), `LAST_30_DAYS` (today + 29 prior calendar days),
 * and `ALL` (0 = full historical ledger).
 */
export function computeBogotaMidnightCutoffMs(
  period: "ALL" | "TODAY" | "LAST_7_DAYS" | "LAST_30_DAYS",
  referenceNowMs = Date.now(),
): number {
  if (period === "ALL") return 0;
  const BOGOTA_OFFSET_MS = 5 * 3600 * 1000;
  const bogotaNow = new Date(referenceNowMs - BOGOTA_OFFSET_MS);
  const todayBogotaMidnightUtcMs =
    Date.UTC(
      bogotaNow.getUTCFullYear(),
      bogotaNow.getUTCMonth(),
      bogotaNow.getUTCDate(),
    ) + BOGOTA_OFFSET_MS;

  if (period === "TODAY") return todayBogotaMidnightUtcMs;
  if (period === "LAST_7_DAYS") return todayBogotaMidnightUtcMs - 6 * 24 * 3600 * 1000;
  return todayBogotaMidnightUtcMs - 29 * 24 * 3600 * 1000;
}

export type FoodFinderLifeStageId = "PUPPY_SMALL" | "ADULT_MEDIUM_LARGE" | "ALL_STAGES";
export type FoodFinderGoalId = "DAILY_FOOD" | "TREATS" | "COMBO_KIT" | "BOTH";

export function resolveFoodFinderMatches<
  T extends {
    handle: string;
    category: string;
    lifeStages: FoodFinderLifeStageId[];
    foodGoals: FoodFinderGoalId[];
  },
>(
  catalog: readonly T[],
  lifeStage: FoodFinderLifeStageId | null,
  foodGoal: FoodFinderGoalId | null,
): T[] {
  if (!lifeStage || !foodGoal) return [];
  return catalog.filter((item) => {
    const stageMatch =
      lifeStage === "ALL_STAGES" ? true : item.lifeStages.includes(lifeStage);
    if (!stageMatch) return false;
    if (foodGoal === "DAILY_FOOD") return item.category === "Alimento Seco";
    if (foodGoal === "TREATS") return item.handle === "galletas-de-higado-samba-pet";
    if (foodGoal === "COMBO_KIT") {
      return (
        item.handle === "kit-entrenamiento-y-nutricion-perros-samba-pet" &&
        item.lifeStages.includes(lifeStage === "ALL_STAGES" ? "ADULT_MEDIUM_LARGE" : lifeStage)
      );
    }
    return true;
  });
}

export function describePresentationCtaLabel(input: {
  unitsPerPack?: number | null;
  isBundle?: boolean;
  isReorder?: boolean;
  requiresWholesaleQuote?: boolean;
  opensOptionsOnly?: boolean;
  variantTitle?: string | null;
}): string {
  if (input.opensOptionsOnly) return "Elegir presentación";
  if (input.requiresWholesaleQuote) return "Solicitar cotización";
  if (input.isReorder) return "Volver a comprar";
  if (input.isBundle) return "Agregar al carrito";
  const units = Math.max(1, input.unitsPerPack ?? 1);
  if (units > 1) {
    const titleLower = (input.variantTitle ?? "").toLowerCase();
    return titleLower.includes("pack") && !titleLower.includes("caja")
      ? "Agregar pack al carrito"
      : "Agregar caja al carrito";
  }
  return "Agregar bolsa al carrito";
}


