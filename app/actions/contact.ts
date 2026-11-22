"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { checkEndpointRateLimit } from "@/lib/commerce/auth";
import { commerceDb } from "@/lib/commerce/db";
import { sendB2BInquiryNotificationEmail } from "@/lib/commerce/email";

export type B2BFormPayload = {
  name: string;
  company: string;
  email: string;
  phone?: string;
  country: string;
  productType: string;
  volume: string;
  message: string;
};

export type B2BActionResult = {
  ok: boolean;
  message: string;
  inquiryId?: string;
  emailProvider?: string;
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
    phone: (payload.phone ?? "").trim().slice(0, 60),
    country: (payload.country ?? "").trim().slice(0, 120),
    productType: (payload.productType ?? "").trim().slice(0, 120),
    volume: (payload.volume ?? "").trim().slice(0, 120),
    message: (payload.message ?? "").trim().slice(0, 4000),
  };

  const fieldErrors: Partial<Record<keyof B2BFormPayload, string>> = {};

  if (clean.name.length < 2) fieldErrors.name = "Por favor ingresa tu nombre completo.";
  if (clean.company.length < 2) fieldErrors.company = "Por favor ingresa el nombre de tu empresa o negocio.";
  if (!EMAIL_RE.test(clean.email)) fieldErrors.email = "Por favor ingresa un correo electrónico válido.";
  const phoneDigits = (clean.phone ?? "").replace(/\D/g, "");
  if (phoneDigits.length < 7) {
    fieldErrors.phone = "Por favor ingresa tu número de teléfono o WhatsApp de contacto (ej. 300 123 4567).";
  }
  if (clean.country.length < 2) fieldErrors.country = "Por favor indica tu ciudad o departamento en Colombia.";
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

  const inquiryId = `B2B-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const formattedColombianPhone =
    phoneDigits.length === 10 && phoneDigits.startsWith("3")
      ? `+57 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3, 6)} ${phoneDigits.slice(6)} (Colombia)`
      : phoneDigits.length === 12 && phoneDigits.startsWith("57")
        ? `+57 ${phoneDigits.slice(2, 5)} ${phoneDigits.slice(5, 8)} ${phoneDigits.slice(8)} (Colombia)`
        : `${clean.phone} (Colombia)`;
  const effectivePhone = formattedColombianPhone;

  // 1. Persist B2B / Supplier / Distributor lead in Commerce DB & PostgreSQL (CRM + Admin Notification + Audit Log)
  await commerceDb.withTransaction((db, outbox) => {
    const emailLower = clean.email.toLowerCase();
    const existingCustomer = db.customers.find((c) => c.email.toLowerCase() === emailLower);
    const nameParts = clean.name.split(/\s+/);
    const firstName = nameParts[0] || clean.name;
    const lastName = nameParts.slice(1).join(" ") || clean.company;
    const inquirySummaryNote = `[${inquiryId} · ${nowIso.slice(0, 10)}] Empresa: ${clean.company} | Teléfono/WhatsApp: ${effectivePhone} | Línea: ${clean.productType} | Volumen: ${clean.volume} | Ciudad: ${clean.country} | Mensaje: ${clean.message}`;

    const structuredLead = {
      inquiryId,
      submittedAt: nowIso,
      name: clean.name,
      company: clean.company,
      email: clean.email,
      phone: effectivePhone,
      city: clean.country,
      productType: clean.productType,
      volume: clean.volume,
      message: clean.message,
    };

    if (existingCustomer) {
      existingCustomer.companyName = clean.company;
      if (clean.phone) existingCustomer.phone = clean.phone;
      existingCustomer.isWholesale = true;
      existingCustomer.updatedAt = nowIso;
      existingCustomer.leadFormDetails = structuredLead;
      existingCustomer.customerOrigin =
        existingCustomer.totalOrders > 0 ? "COMPRADOR_Y_FORMULARIO" : "FORMULARIO_WEB";
      existingCustomer.customerTier =
        existingCustomer.tierOverride ??
        (existingCustomer.totalOrders >= 2 || existingCustomer.totalSpentCop >= 300000
          ? "PRO"
          : existingCustomer.totalOrders >= 1
            ? "NORMAL"
            : "INTERESADO");
      for (const tag of ["FORMULARIO_WEB", "INTERESADO", "B2B_PROVEEDOR", "MAYORISTA"]) {
        if (!existingCustomer.tags.includes(tag)) {
          existingCustomer.tags.push(tag);
        }
      }
      existingCustomer.internalNotes = existingCustomer.internalNotes
        ? `${inquirySummaryNote}\n${existingCustomer.internalNotes}`
        : inquirySummaryNote;
    } else {
      db.customers.unshift({
        id: `cust-b2b-${crypto.randomUUID().slice(0, 8)}`,
        firstName,
        lastName,
        email: clean.email,
        phone: effectivePhone,
        documentType: "NIT",
        documentNumber: "FORMULARIO-WEB",
        companyName: clean.company,
        isWholesale: true,
        marketingConsent: true,
        whatsappConsent: true,
        tags: ["FORMULARIO_WEB", "INTERESADO", "B2B_PROVEEDOR", "MAYORISTA"],
        segments: ["B2B_CORPORATE", clean.country],
        internalNotes: inquirySummaryNote,
        totalOrders: 0,
        totalSpentCop: 0,
        customerOrigin: "FORMULARIO_WEB",
        customerTier: "INTERESADO",
        tierOverride: null,
        leadFormDetails: structuredLead,
        createdAt: nowIso,
        updatedAt: nowIso,
        addresses: [
          {
            id: `addr-b2b-${crypto.randomUUID().slice(0, 6)}`,
            label: "Formulario Web",
            recipient: clean.name,
            phone: effectivePhone,
            addressLine1: clean.company,
            city: clean.country,
            department: clean.country,
            country: "CO",
            isDefault: true,
          },
        ],
      });
    }

    outbox.notify({
      idempotencyKey: `notify-${inquiryId}`,
      channel: "EMAIL",
      recipient: process.env.CONTACT_NOTIFICATION_EMAIL ?? "munarsantiago1@gmail.com",
      eventTrigger: "order.created",
      title: `Nueva Solicitud B2B / Proveedor (${inquiryId})`,
      body: `${clean.company} (${clean.name} · ${clean.email}) solicitó cotización para ${clean.productType} (${clean.volume}).`,
    });

    outbox.audit({
      actorEmail: clean.email,
      actorRole: "SALES_MANAGER",
      action: "B2B_SUPPLIER_INQUIRY_RECEIVED",
      entityType: "B2BInquiry",
      entityId: inquiryId,
      summary: `Solicitud B2B/Proveedor recibida de ${clean.company} (${clean.name} · ${clean.email} · Tel: ${effectivePhone}) — ${clean.productType} [${clean.volume}].`,
    });
  });

  // 2. Send notification email directly to merchant inbox (munarsantiago1@gmail.com / CONTACT_NOTIFICATION_EMAIL)
  const emailResult = await sendB2BInquiryNotificationEmail({
    inquiryId,
    ...clean,
  });

  let activeProvider: string = emailResult.provider;

  // 3. Support Web3Forms (WEB3FORMS_ACCESS_KEY / NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY)
  const web3FormsKey = (
    process.env.WEB3FORMS_ACCESS_KEY ??
    process.env.NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY ??
    ""
  ).trim();
  if (web3FormsKey) {
    const w3Res = await fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        access_key: web3FormsKey,
        subject: `[Quavite B2B / Proveedores] ${clean.company} — ${clean.name}`,
        from_name: "Quavite Colombia B2B",
        replyto: clean.email,
        inquiryId,
        ...clean,
      }),
    }).catch(() => null);
    if (w3Res?.ok) {
      activeProvider = "WEB3FORMS";
    }
  }

  // 4. Support Formspree / Custom Endpoint (FORMSPREE_ENDPOINT / NEXT_PUBLIC_FORMSPREE_ENDPOINT / CONTACT_WEBHOOK_URL)
  const externalEndpoint = (
    process.env.FORMSPREE_ENDPOINT ??
    process.env.NEXT_PUBLIC_FORMSPREE_ENDPOINT ??
    process.env.NEXT_PUBLIC_SUPPLIER_FORM_ENDPOINT ??
    process.env.CONTACT_WEBHOOK_URL ??
    ""
  ).trim();
  if (externalEndpoint) {
    const extRes = await fetch(externalEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        source: "quavite-b2b",
        inquiryId,
        submittedAt: nowIso,
        ...clean,
      }),
    }).catch(() => null);
    if (extRes?.ok) {
      activeProvider = externalEndpoint.includes("formspree") ? "FORMSPREE" : "WEBHOOK";
    }
  }

  revalidatePath("/admin");

  return {
    ok: true,
    inquiryId,
    emailProvider: activeProvider,
    message: `¡Solicitud recibida con éxito (${inquiryId})! Hemos enviado tus datos de ${clean.company} a nuestro correo de dirección comercial y te responderemos en menos de 24 horas hábiles.`,
  };
}
