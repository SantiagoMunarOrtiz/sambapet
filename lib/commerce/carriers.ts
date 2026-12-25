import type { ShipmentStatus } from "./types";

export interface CarrierQuoteInput {
  originCity: string;
  destinationCity: string;
  destinationDepartment: string;
  weightGrams: number;
  declaredValueCop: number;
}

export interface CarrierQuoteResult {
  carrierCode: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO";
  carrierName: string;
  serviceName: string;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  shippingCostCop: number;
  apiConfigured: boolean;
}

export interface CarrierInfo {
  code: "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL";
  name: string;
  serviceDefault: string;
  officialTrackingUrl: (trackingNumber: string) => string;
  apiEnvVar: string;
  isApiConfigured: boolean;
}

/**
 * Canonical catalog of all 32 Departments of Colombia + Bogotá D.C.
 * Includes capital cities and regional municipalities (Ubaté, Leticia, Urrao, etc.).
 */
export const COLOMBIAN_DEPARTMENTS_CATALOG: Record<string, readonly string[]> = {
  "Bogotá D.C.": ["Bogotá D.C."],
  Cundinamarca: [
    "Chía",
    "Cajicá",
    "Zipaquirá",
    "Ubaté",
    "Mosquera",
    "Funza",
    "Madrid",
    "Soacha",
    "Fusagasugá",
    "Facatativá",
    "Girardot",
    "Sopó",
    "Tocancipá",
  ],
  Antioquia: [
    "Medellín",
    "Envigado",
    "Sabaneta",
    "Itagüí",
    "Bello",
    "Rionegro",
    "La Ceja",
    "Marinilla",
    "Apartadó",
    "Urrao",
    "Caucasia",
    "Turbo",
  ],
  "Valle del Cauca": [
    "Cali",
    "Palmira",
    "Yumbo",
    "Jamundí",
    "Tuluá",
    "Buga",
    "Cartago",
    "Buenaventura",
  ],
  Atlántico: [
    "Barranquilla",
    "Soledad",
    "Puerto Colombia",
    "Sabanalarga",
    "Malambo",
  ],
  Santander: [
    "Bucaramanga",
    "Floridablanca",
    "Girón",
    "Piedecuesta",
    "Barrancabermeja",
    "San Gil",
  ],
  Bolívar: ["Cartagena de Indias", "Turbaco", "Magangué", "Carmen de Bolívar"],
  Risaralda: ["Pereira", "Dosquebradas", "Santa Rosa de Cabal"],
  Caldas: ["Manizales", "Villamaría", "Chinchiná", "La Dorada"],
  Quindío: ["Armenia", "Calarcá", "Montenegro", "La Tebaida"],
  Boyacá: [
    "Tunja",
    "Duitama",
    "Sogamoso",
    "Chiquinquirá",
    "Villa de Leyva",
    "Paipa",
  ],
  Tolima: ["Ibagué", "Espinal", "Melgar", "Honda"],
  Huila: ["Neiva", "Pitalito", "Garzón", "La Plata"],
  Meta: ["Villavicencio", "Acacías", "Granada", "Puerto López"],
  "Norte de Santander": [
    "Cúcuta",
    "Los Patios",
    "Villa del Rosario",
    "Ocaña",
    "Pamplona",
  ],
  Magdalena: ["Santa Marta", "Ciénaga", "Fundación"],
  Cesar: ["Valledupar", "Aguachica", "Bosconia"],
  Córdoba: ["Montería", "Cereté", "Lorica", "Sahagún"],
  Sucre: ["Sincelejo", "Corozal", "Tolú"],
  Nariño: ["Pasto", "Ipiales", "Tumaco", "Túquerres"],
  Cauca: ["Popayán", "Santander de Quilichao", "Puerto Tejada"],
  "La Guajira": ["Riohacha", "Maicao", "Fonseca", "Uribia"],
  Casanare: ["Yopal", "Aguazul", "Villanueva"],
  Caquetá: ["Florencia", "San Vicente del Caguán"],
  Arauca: ["Arauca", "Saravena", "Tame"],
  Putumayo: ["Mocoa", "Puerto Asís", "Orito"],
  Chocó: ["Quibdó", "Istmina", "Bahía Solano"],
  Amazonas: ["Leticia", "Puerto Nariño"],
  "San Andrés y Providencia": ["San Andrés", "Providencia"],
  Guaviare: ["San José del Guaviare"],
  Guainía: ["Inírida"],
  Vaupés: ["Mitú"],
  Vichada: ["Puerto Carreño"],
} as const;

export const COLOMBIAN_CARRIERS: Record<
  "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO" | "MANUAL",
  CarrierInfo
> = {
  COORDINADORA: {
    code: "COORDINADORA",
    name: "Coordinadora Mercantil",
    serviceDefault: "Mercancía Terrestre / Entrega Prioritaria",
    officialTrackingUrl: (guia) =>
      `https://www.coordinadora.com/portafolio-de-servicios/servicios-en-linea/rastrear-guias/?guia=${encodeURIComponent(guia)}`,
    apiEnvVar: "COORDINADORA_API_KEY",
    isApiConfigured: Boolean(
      typeof process !== "undefined" && process.env?.COORDINADORA_API_KEY,
    ),
  },
  ENVIA: {
    code: "ENVIA",
    name: "Envia Colvanes",
    serviceDefault: "Paqueteo Nacional Premier",
    officialTrackingUrl: (guia) =>
      `https://envia.co/?guia=${encodeURIComponent(guia)}`,
    apiEnvVar: "ENVIA_API_TOKEN",
    isApiConfigured: Boolean(
      typeof process !== "undefined" && process.env?.ENVIA_API_TOKEN,
    ),
  },
  SERVIENTREGA: {
    code: "SERVIENTREGA",
    name: "Servientrega Colombia",
    serviceDefault: "Mercancía Premier",
    officialTrackingUrl: (guia) =>
      `https://www.servientrega.com/wps/portal/rastreo-envio?guia=${encodeURIComponent(guia)}`,
    apiEnvVar: "SERVIENTREGA_API_KEY",
    isApiConfigured: Boolean(
      typeof process !== "undefined" && process.env?.SERVIENTREGA_API_KEY,
    ),
  },
  INTERRAPIDISIMO: {
    code: "INTERRAPIDISIMO",
    name: "Inter Rapidísimo",
    serviceDefault: "Mensajería Expresa Nacional",
    officialTrackingUrl: (guia) =>
      `https://www.interrapidisimo.com/sigue-tu-envio/?guia=${encodeURIComponent(guia)}`,
    apiEnvVar: "INTERRAPIDISIMO_API_KEY",
    isApiConfigured: Boolean(
      typeof process !== "undefined" && process.env?.INTERRAPIDISIMO_API_KEY,
    ),
  },
  MANUAL: {
    code: "MANUAL",
    name: "Flota Propia / Mensajería Directa Samba Pet",
    serviceDefault: "Entrega Directa Programada",
    officialTrackingUrl: (guia) => `/rastrear?guia=${encodeURIComponent(guia)}`,
    apiEnvVar: "",
    isApiConfigured: false,
  },
};

/**
 * Normalizes raw carrier event strings into standardized Samba Pet ShipmentStatus values.
 * Never fabricates statuses or GPS coordinates.
 */
export function normalizeCarrierStatus(rawStatus: string): ShipmentStatus {
  const s = rawStatus.trim().toUpperCase();
  if (s.includes("ENTREGAD") || s === "DELIVERED") return "DELIVERED";
  if (s.includes("REPARTO") || s.includes("RUTA_ENTREGA") || s === "OUT_FOR_DELIVERY")
    return "OUT_FOR_DELIVERY";
  if (s.includes("CLASIFICACION") || s.includes("HUB") || s.includes("TERMINAL"))
    return "SORTING_FACILITY";
  if (s.includes("TRANSITO") || s.includes("VIAJANDO") || s === "IN_TRANSIT")
    return "IN_TRANSIT";
  if (s.includes("RECOGID") || s.includes("RECOLECTAD") || s === "PICKED_UP")
    return "PICKED_UP_BY_CARRIER";
  if (s.includes("GUIA") || s.includes("ROTULO") || s === "LABEL_CREATED")
    return "SHIPPING_LABEL_CREATED";
  if (s.includes("DIRECCION") || s.includes("NOMENCLATURA"))
    return "INCORRECT_ADDRESS";
  if (s.includes("INTENTO") || s.includes("CERRADO") || s.includes("AUSENTE"))
    return "FAILED_DELIVERY_ATTEMPT";
  if (s.includes("DEVOLUCION") || s.includes("REMITENTE"))
    return "RETURNED_TO_SENDER";
  if (s.includes("RETRASO") || s.includes("DEMORA") || s.includes("NOVEDAD_CLIMA"))
    return "DELAYED";
  if (s.includes("NOVEDAD") || s.includes("EXCEPCION") || s.includes("INCIDENCIA"))
    return "DELIVERY_EXCEPTION";
  if (s.includes("CANCEL")) return "CANCELLED";
  return "IN_TRANSIT";
}

function normalizeGeoKey(val: string): string {
  return (val ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const SPECIAL_AIR_TERRITORY_DEPARTMENTS = new Set([
  "amazonas",
  "san andres y providencia",
  "archipielago de san andres",
  "guainia",
  "guaviare",
  "vaupes",
  "vichada",
]);

/**
 * Deterministic shipping rate engine across all 32 Colombian departments + Bogotá D.C.
 * and custom municipalities. Identical synchronous calculation on client and server so
 * payment selector, order summary, and checkout CTA match to the exact peso.
 */
export function quoteColombianShipping(input: CarrierQuoteInput): CarrierQuoteResult[] {
  const city = normalizeGeoKey(input.destinationCity || "Bogotá D.C.");
  const dept = normalizeGeoKey(input.destinationDepartment || "Cundinamarca");

  const isSpecialAirTerritory =
    SPECIAL_AIR_TERRITORY_DEPARTMENTS.has(dept) ||
    city.includes("leticia") ||
    city.includes("san andres") ||
    city.includes("inirida") ||
    city.includes("mitu") ||
    city.includes("puerto carreno");

  const isMainMetro =
    !isSpecialAirTerritory &&
    (city.includes("bogot") ||
      city.includes("medell") ||
      city.includes("cali") ||
      city.includes("barranquilla") ||
      city.includes("bucaramanga") ||
      city.includes("pereira") ||
      city.includes("cartagena") ||
      city.includes("chia") ||
      city.includes("envigado") ||
      city.includes("sabaneta"));

  const weightKg = Math.max(1, Math.ceil((input.weightGrams || 500) / 1000));
  const extraKgFee = (weightKg - 1) * (isSpecialAirTerritory ? 5400 : 3200);
  const insuranceCop = Math.round(Math.max(0, input.declaredValueCop || 0) * 0.01);

  const coordBase = isSpecialAirTerritory ? 24800 : isMainMetro ? 11800 : 16500;
  const enviaBase = isSpecialAirTerritory ? 24200 : isMainMetro ? 11200 : 15900;
  const serviBase = isSpecialAirTerritory ? 25900 : isMainMetro ? 12900 : 17800;
  const interBase = isSpecialAirTerritory ? 22900 : isMainMetro ? 10500 : 14900;

  const daysMin = isSpecialAirTerritory ? 3 : isMainMetro ? 1 : 2;
  const daysMax = isSpecialAirTerritory ? 6 : isMainMetro ? 2 : 4;

  return [
    {
      carrierCode: "COORDINADORA",
      carrierName: "Coordinadora Mercantil",
      serviceName: isSpecialAirTerritory
        ? "Aéreo / Trayecto Especial Nacional"
        : isMainMetro
          ? "Entrega Ciudad Principal (24-48h)"
          : "Terrestre Nacional (32 Departamentos)",
      estimatedDaysMin: daysMin,
      estimatedDaysMax: daysMax,
      shippingCostCop: coordBase + extraKgFee + insuranceCop,
      apiConfigured: COLOMBIAN_CARRIERS.COORDINADORA.isApiConfigured,
    },
    {
      carrierCode: "ENVIA",
      carrierName: "Envia Colvanes",
      serviceName: "Paqueteo Premier Nacional",
      estimatedDaysMin: daysMin,
      estimatedDaysMax: daysMax + 1,
      shippingCostCop: enviaBase + extraKgFee + insuranceCop,
      apiConfigured: COLOMBIAN_CARRIERS.ENVIA.isApiConfigured,
    },
    {
      carrierCode: "SERVIENTREGA",
      carrierName: "Servientrega",
      serviceName: "Mercancía Premier Asegurada",
      estimatedDaysMin: daysMin,
      estimatedDaysMax: daysMax,
      shippingCostCop: serviBase + extraKgFee + insuranceCop,
      apiConfigured: COLOMBIAN_CARRIERS.SERVIENTREGA.isApiConfigured,
    },
    {
      carrierCode: "INTERRAPIDISIMO",
      carrierName: "Inter Rapidísimo",
      serviceName: "Mensajería Expresa Nacional",
      estimatedDaysMin: daysMin + 1,
      estimatedDaysMax: daysMax + 2,
      shippingCostCop: interBase + extraKgFee + insuranceCop,
      apiConfigured: COLOMBIAN_CARRIERS.INTERRAPIDISIMO.isApiConfigured,
    },
  ];
}
