"use server";

import { headers } from "next/headers";
import { checkEndpointRateLimit } from "@/lib/commerce/auth";

export type B2BFormPayload = {
  name: string;
  company: string;
  email: string;
  country: string;
  productType: string;
  volume: string;
  message: string;
};

export type B2BActionResult = {
  ok: boolean;
  message: string;
  fieldErrors?: Partial<Record<keyof B2BFormPayload, string>>;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function submitB2BInquiryAction(payload: B2BFormPayload): Promise<B2BActionResult> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1";
  const rateCheck = checkEndpointRateLimit(`b2b-inquiry:${ip}`, 10, 60_000);
  if (!rateCheck.allowed) {
    return {
      ok: false,
      message: `Demasiadas solicitudes enviadas. Por favor intenta de nuevo en ${rateCheck.retryAfterSeconds} segundos.`,
    };
  }

  const clean: B2BFormPayload = {
    name: (payload.name ?? "").trim().slice(0, 150),
    company: (payload.company ?? "").trim().slice(0, 150),
    email: (payload.email ?? "").trim().slice(0, 200),
    country: (payload.country ?? "").trim().slice(0, 120),
    productType: (payload.productType ?? "").trim().slice(0, 120),
    volume: (payload.volume ?? "").trim().slice(0, 120),
    message: (payload.message ?? "").trim().slice(0, 4000),
  };

  const fieldErrors: Partial<Record<keyof B2BFormPayload, string>> = {};

  if (clean.name.length < 2) fieldErrors.name = "Por favor ingresa tu nombre completo.";
  if (clean.company.length < 2) fieldErrors.company = "Por favor ingresa el nombre de tu empresa.";
  if (!EMAIL_RE.test(clean.email)) fieldErrors.email = "Por favor ingresa un correo corporativo válido.";
  if (clean.country.length < 2) fieldErrors.country = "Por favor indica tu país o ciudad.";
  if (!clean.productType) fieldErrors.productType = "Por favor selecciona el tipo de producto.";
  if (!clean.volume) fieldErrors.volume = "Por favor selecciona el volumen aproximado.";
  if (clean.message.length < 10) {
    fieldErrors.message = "Por favor cuéntanos más detalles de tu requerimiento (mínimo 10 caracteres).";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      message: "Por favor revisa los campos señalados e inténtalo nuevamente.",
      fieldErrors,
    };
  }

  const webhookUrl = process.env.CONTACT_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "quavite-b2b",
          submittedAt: new Date().toISOString(),
          ...clean,
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          message: "No pudimos enviar tu solicitud en este momento. Intenta nuevamente en unos minutos.",
        };
      }
    } catch {
      return {
        ok: false,
        message: "Error de conexión al enviar la solicitud. Por favor intenta de nuevo.",
      };
    }
  }

  return {
    ok: true,
    message:
      "Gracias. Nuestro equipo de ingeniería comercial te contactará en menos de 24 horas hábiles.",
  };
}
