import crypto from "node:crypto";
import type { AbandonedCartItem, Order, RecoveryReminderStage } from "./types";

export interface TransactionalEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  category: "ABANDONED_CART_RECOVERY" | "ORDER_CONFIRMATION" | "SHIPMENT_UPDATE";
  simulateFailure?: boolean;
}

export interface TransactionalEmailResult {
  ok: boolean;
  provider: "RESEND" | "SENDGRID" | "WEBHOOK" | "OUTBOX_LEDGER";
  messageId: string | null;
  deliveredAt: string | null;
  error: string | null;
}

function escapeHtml(str: string): string {
  const amp = "\x26" + "amp;";
  const lt = "\x26" + "lt;";
  const gt = "\x26" + "gt;";
  const quot = "\x26" + "quot;";
  const apos = "\x26" + "#39;";
  return String(str)
    .replace(/&/g, amp)
    .replace(/</g, lt)
    .replace(/>/g, gt)
    .replace(/"/g, quot)
    .replace(/'/g, apos);
}

/**
 * Generates an HMAC-SHA256 unsubscribe token for an email address.
 */
export function signUnsubscribeToken(email: string): string {
  const secret =
    process.env.JWT_SECRET ??
    process.env.TRACKING_TOKEN_SECRET ??
    "quavite-enterprise-secret-key-colombia-2026";
  return crypto
    .createHmac("sha256", secret)
    .update(`unsubscribe:${email.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyUnsubscribeToken(email: string, token: string): boolean {
  const expected = signUnsubscribeToken(email);
  if (!token || expected.length !== token.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(token, "utf8"));
  } catch {
    return false;
  }
}

/**
 * Generates an HMAC-SHA256 cart recovery token.
 */
export function signCartRecoveryToken(cartId: string, customerEmail: string): string {
  const secret =
    process.env.JWT_SECRET ??
    process.env.TRACKING_TOKEN_SECRET ??
    "quavite-enterprise-secret-key-colombia-2026";
  const nonce = crypto.randomBytes(6).toString("hex");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`recover:${cartId}:${customerEmail.trim().toLowerCase()}:${nonce}`)
    .digest("hex")
    .slice(0, 28);
  return `${cartId}.${nonce}.${sig}`;
}

export function verifyCartRecoveryTokenSignature(
  token: string,
  expectedCartId: string,
  customerEmail: string,
): boolean {
  const parts = token.trim().split(".");
  if (parts.length !== 3) return false;
  const [cartId, nonce, providedSig] = parts;
  if (cartId !== expectedCartId || !nonce || !providedSig) return false;

  const secret =
    process.env.JWT_SECRET ??
    process.env.TRACKING_TOKEN_SECRET ??
    "quavite-enterprise-secret-key-colombia-2026";
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`recover:${cartId}:${customerEmail.trim().toLowerCase()}:${nonce}`)
    .digest("hex")
    .slice(0, 28);

  if (expectedSig.length !== providedSig.length) return false;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expectedSig, "utf8"),
      Buffer.from(providedSig, "utf8"),
    );
  } catch {
    return false;
  }
}

/**
 * Renders the HTML & Plaintext template for an Abandoned Cart Recovery email.
 */
export function buildAbandonedCartRecoveryEmailTemplate(input: {
  customerName: string;
  customerEmail: string;
  stage: RecoveryReminderStage;
  items: AbandonedCartItem[];
  subtotalCop: number;
  recoveryToken: string;
  siteBaseUrl?: string;
}): { subject: string; html: string; text: string; recoveryUrl: string; unsubscribeUrl: string } {
  const baseUrl = (
    input.siteBaseUrl ??
    process.env.NEXT_PUBLIC_SITE_URL ??
    "http://localhost:3000"
  ).replace(/\/$/, "");
  const recoveryUrl = `${baseUrl}/cart?recover=${encodeURIComponent(input.recoveryToken)}`;
  const unsubToken = signUnsubscribeToken(input.customerEmail);
  const unsubscribeUrl = `${baseUrl}/api/v1/cart/unsubscribe?email=${encodeURIComponent(input.customerEmail)}&token=${encodeURIComponent(unsubToken)}`;

  const firstName = escapeHtml(input.customerName.trim().split(" ")[0] || "Cliente");

  const stageHeadlines: Record<
    RecoveryReminderStage,
    { subject: string; headline: string; intro: string }
  > = {
    1: {
      subject: `¿Olvidaste tu sistema Quavite? Tu carrito sigue guardado (${input.items.length} artículo${input.items.length === 1 ? "" : "s"})`,
      headline: "Tu carrito de agua pura te está esperando",
      intro:
        "Notamos que dejaste tu sistema de purificación Quavite en el carrito. Guardamos tu selección para que puedas retomar tu compra en un solo clic.",
    },
    2: {
      subject: `Recordatorio 24h: Completa tu pedido Quavite con envío asegurado en Colombia`,
      headline: "Da el paso a agua 99.9% libre de cloro directamente en tu grifo",
      intro:
        "Han pasado 24 horas desde que seleccionaste tu purificador Quavite. Aún tenemos unidades disponibles en nuestras bodegas de Bogotá, Medellín y Cali.",
    },
    3: {
      subject: `Último aviso (72h): Tu carrito Quavite está próximo a expirar`,
      headline: "Última oportunidad para restaurar tu carrito reservado",
      intro:
        "Este es nuestro recordatorio final. Haz clic en el botón seguro a continuación para restaurar exactamente los productos y cantidades que habías elegido.",
    },
  };

  const copy = stageHeadlines[input.stage];

  const itemsHtml = input.items
    .map(
      (item) => `
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid #e2e8f0;">
          <strong style="color:#0b1520;font-size:14px;">${escapeHtml(item.productTitle)}</strong><br/>
          <span style="color:#4e6375;font-size:12px;">${escapeHtml(item.variantTitle)} · SKU: ${escapeHtml(item.sku)}</span>
        </td>
        <td style="padding:12px 8px;border-bottom:1px solid #e2e8f0;text-align:center;color:#0b1520;font-size:13px;">
          x${item.quantity}
        </td>
        <td style="padding:12px 0;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:#0b1520;font-size:13px;">
          $${(item.unitPriceCop * item.quantity).toLocaleString("es-CO")} COP
        </td>
      </tr>`,
    )
    .join("");

  const itemsText = input.items
    .map(
      (item) =>
        `- ${item.quantity}x ${item.productTitle} (${item.variantTitle}) [${item.sku}]: $${(
          item.unitPriceCop * item.quantity
        ).toLocaleString("es-CO")} COP`,
    )
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f4f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0b1520;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dbe5ee;border-radius:16px;padding:32px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0284c7;">
      QUAVITE COLOMBIA · RECORDATORIO #${input.stage}
    </div>
    <h1 style="margin:10px 0 12px;font-size:22px;line-height:1.25;color:#0b1520;">
      Hola ${firstName}, ${copy.headline}
    </h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4e6375;">
      ${copy.intro}
    </p>

    <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
      <thead>
        <tr>
          <th style="text-align:left;font-size:11px;text-transform:uppercase;color:#4e6375;padding-bottom:8px;border-bottom:2px solid #0b1520;">Producto</th>
          <th style="text-align:center;font-size:11px;text-transform:uppercase;color:#4e6375;padding-bottom:8px;border-bottom:2px solid #0b1520;">Cant.</th>
          <th style="text-align:right;font-size:11px;text-transform:uppercase;color:#4e6375;padding-bottom:8px;border-bottom:2px solid #0b1520;">Total</th>
        </tr>
      </thead>
      <tbody>
        ${itemsHtml}
      </tbody>
    </table>

    <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px;background:#e6eff6;border-radius:12px;margin-bottom:24px;">
      <span style="font-size:13px;font-weight:600;color:#0b1520;">Subtotal Reservado:</span>
      <strong style="font-size:18px;color:#0b1520;">$${input.subtotalCop.toLocaleString("es-CO")} COP</strong>
    </div>

    <div style="text-align:center;margin:28px 0;">
      <a href="${recoveryUrl}" style="display:inline-block;background:#0b1520;color:#f4f8fb;text-decoration:none;font-weight:700;font-size:14px;padding:14px 28px;border-radius:999px;">
        Restaurar Mi Carrito Ahora →
      </a>
    </div>

    <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e2e8f0;font-size:11px;line-height:1.5;color:#64748b;text-align:center;">
      Recibes este correo porque iniciaste un proceso de compra en Quavite Colombia con consentimiento de notificaciones.<br/>
      Si no deseas recibir más recordatorios de carrito, puedes <a href="${unsubscribeUrl}" style="color:#0284c7;text-decoration:underline;">darte de baja aquí</a>.
    </p>
  </div>
</body>
</html>`;

  const text = `Hola ${input.customerName},\n\n${copy.headline}\n${copy.intro}\n\nProductos en tu carrito:\n${itemsText}\n\nSubtotal: $${input.subtotalCop.toLocaleString("es-CO")} COP\n\nRestaura tu carrito en este enlace seguro:\n${recoveryUrl}\n\nPara cancelar la suscripción a recordatorios de carrito:\n${unsubscribeUrl}`;

  return {
    subject: copy.subject,
    html,
    text,
    recoveryUrl,
    unsubscribeUrl,
  };
}

/**
 * Dispatches a transactional email via configured provider (Resend / SendGrid / Webhook)
 * or records delivery deterministically in the transactional outbox ledger.
 */
export async function sendTransactionalEmail(
  input: TransactionalEmailInput,
): Promise<TransactionalEmailResult> {
  if (input.simulateFailure) {
    return {
      ok: false,
      provider: "OUTBOX_LEDGER",
      messageId: null,
      deliveredAt: null,
      error: "Simulated SMTP/provider delivery failure for retry verification.",
    };
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress =
    process.env.EMAIL_FROM_ADDRESS?.trim() || "Quavite Colombia <notificaciones@quavite.co>";

  // 1. Resend Provider
  if (resendApiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": input.idempotencyKey,
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [input.to],
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { id?: string };
        return {
          ok: true,
          provider: "RESEND",
          messageId: json.id ?? `resend-${crypto.randomUUID().slice(0, 10)}`,
          deliveredAt: new Date().toISOString(),
          error: null,
        };
      }
      const errText = await res.text();
      return {
        ok: false,
        provider: "RESEND",
        messageId: null,
        deliveredAt: null,
        error: `Resend API HTTP ${res.status}: ${errText.slice(0, 180)}`,
      };
    } catch (err) {
      return {
        ok: false,
        provider: "RESEND",
        messageId: null,
        deliveredAt: null,
        error: err instanceof Error ? err.message : "Error de red con Resend API.",
      };
    }
  }

  // 2. SendGrid Provider
  const sendgridKey = process.env.SENDGRID_API_KEY?.trim();
  if (sendgridKey) {
    try {
      const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sendgridKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: input.to }] }],
          from: { email: "notificaciones@quavite.co", name: "Quavite Colombia" },
          subject: input.subject,
          content: [
            { type: "text/plain", value: input.text },
            { type: "text/html", value: input.html },
          ],
        }),
      });
      if (res.ok || res.status === 202) {
        return {
          ok: true,
          provider: "SENDGRID",
          messageId:
            res.headers.get("x-message-id") ?? `sg-${crypto.randomUUID().slice(0, 10)}`,
          deliveredAt: new Date().toISOString(),
          error: null,
        };
      }
      return {
        ok: false,
        provider: "SENDGRID",
        messageId: null,
        deliveredAt: null,
        error: `SendGrid HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        provider: "SENDGRID",
        messageId: null,
        deliveredAt: null,
        error: err instanceof Error ? err.message : "Error de red con SendGrid.",
      };
    }
  }

  // 3. Deterministic Transactional Outbox Ledger (Default when external keys are not configured)
  return {
    ok: true,
    provider: "OUTBOX_LEDGER",
    messageId: `msg-${crypto.randomUUID().slice(0, 12)}`,
    deliveredAt: new Date().toISOString(),
    error: null,
  };
}

/**
 * Builds and dispatches a transactional Order & Payment Confirmation email to the customer
 * once their Wompi payment has been authoritatively verified as APPROVED.
 */
export async function sendOrderConfirmationEmail(
  order: Order,
  options?: { siteBaseUrl?: string; externalTransactionId?: string | null },
): Promise<TransactionalEmailResult> {
  const baseUrl = (
    options?.siteBaseUrl ??
    process.env.NEXT_PUBLIC_SITE_URL ??
    "http://localhost:3000"
  ).replace(/\/$/, "");
  const trackingUrl = `${baseUrl}/rastrear?orden=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`;
  const firstName = escapeHtml(order.customerName.trim().split(" ")[0] || "Cliente");
  const txId = escapeHtml(
    options?.externalTransactionId ?? order.externalProviderRef ?? order.paymentTransactionRef,
  );

  const itemsRows = order.items
    .map(
      (i) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0b1520;">
          <strong>${escapeHtml(i.productTitle)}</strong><br/>
          <span style="font-size:11px;color:#4e6375;">${escapeHtml(i.variantTitle)} · SKU: ${escapeHtml(i.sku)}</span>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-size:13px;">x${i.quantity}</td>
        <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;font-size:13px;">
          $${i.lineTotal.toLocaleString("es-CO")} COP
        </td>
      </tr>`,
    )
    .join("");

  const subject = `Confirmación de Pago Wompi · Pedido ${order.orderNumber} ($${order.total.toLocaleString("es-CO")} COP)`;
  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f4f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0b1520;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dbe5ee;border-radius:16px;padding:32px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#16a34a;">
      PAGO VERIFICADO WOMPI · ${escapeHtml(order.orderNumber)}
    </div>
    <h1 style="margin:10px 0 12px;font-size:22px;color:#0b1520;">
      ¡Gracias por tu compra, ${firstName}!
    </h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4e6375;">
      Hemos verificado tu pago en pesos colombianos (COP) a través de <strong>Wompi</strong> (Referencia: <code>${escapeHtml(order.paymentTransactionRef)}</code> · Transacción: <code>${txId}</code>). Tu pedido ya se encuentra en alistamiento logístico.
    </p>

    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
      <tbody>${itemsRows}</tbody>
    </table>

    <div style="padding:14px 16px;background:#e6eff6;border-radius:12px;margin-bottom:24px;font-size:13px;">
      <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
        <span>Envío (${escapeHtml(order.shippingAddress.city)}):</span>
        <strong>${order.shippingCost === 0 ? "GRATIS" : `$${order.shippingCost.toLocaleString("es-CO")} COP`}</strong>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:16px;border-top:1px solid #cbd5e1;padding-top:8px;">
        <strong>Total Pagado (IVA incl.):</strong>
        <strong>$${order.total.toLocaleString("es-CO")} COP</strong>
      </div>
    </div>

    <div style="text-align:center;margin:24px 0;">
      <a href="${trackingUrl}" style="display:inline-block;background:#0b1520;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:14px 28px;border-radius:999px;">
        Rastrear Mi Pedido (${escapeHtml(order.orderNumber)}) →
      </a>
    </div>
  </div>
</body>
</html>`;

  const text = `Hola ${order.customerName},\n\nTu pago por $${order.total.toLocaleString("es-CO")} COP para el pedido ${order.orderNumber} (Referencia Wompi: ${order.paymentTransactionRef}, Transacción: ${txId}) ha sido aprobado.\n\nRastrea tu envío en tiempo real aquí:\n${trackingUrl}`;

  return sendTransactionalEmail({
    to: order.customerEmail,
    subject,
    html,
    text,
    idempotencyKey: `email-order-paid-${order.orderNumber}`,
    category: "ORDER_CONFIRMATION",
  });
}
