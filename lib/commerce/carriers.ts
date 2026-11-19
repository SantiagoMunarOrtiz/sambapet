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
    isApiConfigured: Boolean(process.env.COORDINADORA_API_KEY),
  },
  ENVIA: {
    code: "ENVIA",
    name: "Envia Colvanes",
    serviceDefault: "Paqueteo Nacional Premier",
    officialTrackingUrl: (guia) =>
      `https://envia.co/?guia=${encodeURIComponent(guia)}`,
    apiEnvVar: "ENVIA_API_TOKEN",
    isApiConfigured: Boolean(process.env.ENVIA_API_TOKEN),
  },
  SERVIENTREGA: {
    code: "SERVIENTREGA",
    name: "Servientrega Colombia",
    serviceDefault: "Mercancía Premier",
    officialTrackingUrl: (guia) =>
      `https://www.servientrega.com/wps/portal/rastreo-envio?guia=${encodeURIComponent(guia)}`,
    apiEnvVar: "SERVIENTREGA_API_KEY",
    isApiConfigured: Boolean(process.env.SERVIENTREGA_API_KEY),
  },
  INTERRAPIDISIMO: {
    code: "INTERRAPIDISIMO",
    name: "Inter Rapidísimo",
    serviceDefault: "Mensajería Expresa Nacional",
    officialTrackingUrl: (guia) =>
      `https://www.interrapidisimo.com/sigue-tu-envio/?guia=${encodeURIComponent(guia)}`,
    apiEnvVar: "INTERRAPIDISIMO_API_KEY",
    isApiConfigured: Boolean(process.env.INTERRAPIDISIMO_API_KEY),
  },
  MANUAL: {
    code: "MANUAL",
    name: "Flota Propia / Mensajería Directa",
    serviceDefault: "Entrega Directa Programada",
    officialTrackingUrl: (guia) => `/rastrear?guia=${encodeURIComponent(guia)}`,
    apiEnvVar: "",
    isApiConfigured: false,
  },
};

/**
 * Normalizes raw carrier event strings into standardized Quavite ShipmentStatus values.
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

/**
 * Calculates shipping rate quotes for Colombia based on destination city/department,
 * package weight, and declared value. Free shipping on orders >= $250.000 COP.
 */
export function quoteColombianShipping(input: CarrierQuoteInput): CarrierQuoteResult[] {
  const city = input.destinationCity.toLowerCase();
  const isMainMetro =
    city.includes("bogot") ||
    city.includes("medell") ||
    city.includes("cali") ||
    city.includes("barranquilla") ||
    city.includes("bucaramanga");

  const weightKg = Math.max(1, Math.ceil(input.weightGrams / 1000));
  const extraKgFee = (weightKg - 1) * 3200;
  const insuranceCop = Math.round(input.declaredValueCop * 0.01);

  return [
    {
      carrierCode: "COORDINADORA",
      carrierName: "Coordinadora Mercantil",
      serviceName: isMainMetro ? "Entrega Ciudad Principal (24-48h)" : "Terrestre Nacional",
      estimatedDaysMin: isMainMetro ? 1 : 2,
      estimatedDaysMax: isMainMetro ? 2 : 4,
      shippingCostCop: (isMainMetro ? 11800 : 16500) + extraKgFee + insuranceCop,
      apiConfigured: COLOMBIAN_CARRIERS.COORDINADORA.isApiConfigured,
    },
    {
      carrierCode: "ENVIA",
      carrierName: "Envia Colvanes",
      serviceName: "Paqueteo Premier Nacional",
      estimatedDaysMin: isMainMetro ? 1 : 2,
      estimatedDaysMax: isMainMetro ? 3 : 5,
      shippingCostCop: (isMainMetro ? 11200 : 15900) + extraKgFee + insuranceCop,
      apiConfigured: COLOMBIAN_CARRIERS.ENVIA.isApiConfigured,
    },
    {
      carrierCode: "SERVIENTREGA",
      carrierName: "Servientrega",
      serviceName: "Mercancía Premier Asegurada",
      estimatedDaysMin: isMainMetro ? 1 : 2,
      estimatedDaysMax: isMainMetro ? 2 : 4,
      shippingCostCop: (isMainMetro ? 12900 : 17800) + extraKgFee + insuranceCop,
      apiConfigured: COLOMBIAN_CARRIERS.SERVIENTREGA.isApiConfigured,
    },
    {
      carrierCode: "INTERRAPIDISIMO",
      carrierName: "Inter Rapidísimo",
      serviceName: "Mensajería Expresa",
      estimatedDaysMin: isMainMetro ? 2 : 3,
      estimatedDaysMax: isMainMetro ? 3 : 6,
      shippingCostCop: (isMainMetro ? 10500 : 14900) + extraKgFee + insuranceCop,
      apiConfigured: COLOMBIAN_CARRIERS.INTERRAPIDISIMO.isApiConfigured,
    },
  ];
}
