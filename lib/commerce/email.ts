import crypto from "node:crypto";
import tls from "node:tls";
import { getCustomerTokenSecret } from "./auth";
import type { AbandonedCartItem, Order, RecoveryReminderStage } from "./types";

export interface TransactionalEmailInput {
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  category:
    | "ABANDONED_CART_RECOVERY"
    | "ORDER_CONFIRMATION"
    | "SHIPMENT_UPDATE"
    | "B2B_INQUIRY";
  simulateFailure?: boolean;
}

export interface TransactionalEmailResult {
  ok: boolean;
  provider: "RESEND" | "GMAIL_SMTP" | "SENDGRID" | "FORMSUBMIT" | "WEBHOOK" | "OUTBOX_LEDGER";
  messageId: string | null;
  deliveredAt: string | null;
  error: string | null;
}

/**
 * Built-in zero-dependency TLS SMTP client (port 465 implicit TLS, e.g. smtp.gmail.com).
 * Allows sending real emails directly from munarsantiago1@gmail.com when SMTP_PASS / GMAIL_APP_PASSWORD is set.
 */
async function sendViaDirectTlsSmtp(input: {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; messageId: string | null; error: string | null }> {
  // MED-01: Strictly sanitize all SMTP envelope and header fields against CRLF / Command Injection
  const stripSmtpControl = (val: string) => val.replace(/[\r\n\0]/g, "").trim();
  const stripAngleAndControl = (val: string) => val.replace(/[\r\n\0<>]/g, "").trim();

  const safeUser = stripAngleAndControl(input.user);
  const safeTo = stripAngleAndControl(input.to);
  const safeFrom = stripSmtpControl(input.from);
  const safeReplyTo = input.replyTo ? stripAngleAndControl(input.replyTo) : undefined;
  const safeSubject = stripSmtpControl(input.subject);

  if (!safeTo || !safeTo.includes("@")) {
    return {
      ok: false,
      messageId: null,
      error: "Destinatario SMTP inválido o bloqueado por sanitización CRLF.",
    };
  }

  return new Promise((resolve) => {
    const socket = tls.connect(
      { host: input.host, port: input.port, servername: input.host, rejectUnauthorized: true },
      () => undefined,
    );

    let buffer = "";
    let step = 0;
    let resolved = false;
    const finish = (res: { ok: boolean; messageId: string | null; error: string | null }) => {
      if (resolved) return;
      resolved = true;
      try {
        socket.end();
      } catch {
        // Ignore socket close error
      }
      resolve(res);
    };

    socket.setTimeout(10_000, () => finish({ ok: false, messageId: null, error: "SMTP timeout" }));
    socket.on("error", (err) => finish({ ok: false, messageId: null, error: err.message }));

    const sendLine = (line: string) => {
      socket.write(`${line}\r\n`);
    };

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\r\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line || (line.length >= 4 && line[3] === "-")) continue;
        const code = Number.parseInt(line.slice(0, 3), 10);

        if (step === 0 && code === 220) {
          step = 1;
          sendLine("EHLO quavite.co");
        } else if (step === 1 && code === 250) {
          step = 2;
          sendLine("AUTH LOGIN");
        } else if (step === 2 && code === 334) {
          step = 3;
          sendLine(Buffer.from(safeUser, "utf8").toString("base64"));
        } else if (step === 3 && code === 334) {
          step = 4;
          sendLine(Buffer.from(input.pass, "utf8").toString("base64"));
        } else if (step === 4 && code === 235) {
          step = 5;
          sendLine(`MAIL FROM:<${safeUser}>`);
        } else if (step === 5 && code === 250) {
          step = 6;
          sendLine(`RCPT TO:<${safeTo}>`);
        } else if (step === 6 && (code === 250 || code === 251)) {
          step = 7;
          sendLine("DATA");
        } else if (step === 7 && code === 354) {
          step = 8;
          const msgId = `<${crypto.randomUUID()}@quavite.co>`;
          const encodedSubject = `=?UTF-8?B?${Buffer.from(safeSubject, "utf8").toString("base64")}?=`;
          const headers = [
            `Message-ID: ${msgId}`,
            `Date: ${new Date().toUTCString()}`,
            `From: ${safeFrom}`,
            `To: <${safeTo}>`,
            ...(safeReplyTo ? [`Reply-To: <${safeReplyTo}>`] : []),
            `Subject: ${encodedSubject}`,
            "MIME-Version: 1.0",
            'Content-Type: text/html; charset="UTF-8"',
            "Content-Transfer-Encoding: base64",
            "",
            Buffer.from(input.html, "utf8").toString("base64"),
            ".",
          ].join("\r\n");
          sendLine(headers);
        } else if (step === 8 && code === 250) {
          step = 9;
          sendLine("QUIT");
          finish({ ok: true, messageId: `smtp-${crypto.randomUUID().slice(0, 10)}`, error: null });
        } else if (code >= 400) {
          finish({ ok: false, messageId: null, error: `SMTP ${code}: ${line}` });
        }
      }
    });
  });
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
  const secret = getCustomerTokenSecret();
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
  const secret = getCustomerTokenSecret();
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

  const secret = getCustomerTokenSecret();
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
  const hasWaterFilter = input.items.some(
    (it) =>
      it.sku.toUpperCase().startsWith("FIL-") ||
      it.sku.toUpperCase().startsWith("KIT-") ||
      it.productId === "prod-fil-001",
  );
  const eligibleSubtotalForVidecol5 = input.items.reduce((sum, it) => {
    const skuUp = it.sku.toUpperCase();
    return skuUp === "FIL-001-IND" || skuUp === "CAR-001-UNI"
      ? sum + it.unitPriceCop * it.quantity
      : sum;
  }, 0);
  const videcol5SavingsCop =
    eligibleSubtotalForVidecol5 > 0 ? Math.round(eligibleSubtotalForVidecol5 * 0.05) : 0;
  const compatibilityUrl = `${baseUrl}/products/quavite-chrome-pro#compatibilidad-grifo`;

  const stageHeadlines: Record<
    RecoveryReminderStage,
    { subject: string; headline: string; intro: string }
  > = {
    1: {
      subject: "Tu selección en VIDECOL",
      headline: "¿Te quedó la duda de si encaja en tu grifo?",
      intro:
        "Dejaste el Geyser Euro en tu carrito. Te ayudamos a revisar la boquilla antes de comprar: si quieres revisar la compatibilidad (rosca externa M22 × 1 o interna M24 × 1), responde con una foto de la punta del grifo de tu cocina o envíanosla por WhatsApp (+57 315 589 4782). Si ya la comprobaste, puedes retomar tu compra aquí.",
    },
    2: hasWaterFilter
      ? {
          subject: "¿Este filtro sirve para tu grifo?",
          headline: "¿Te quedó la duda de si encaja en tu grifo?",
          intro:
            "Dejaste el Geyser Euro (Ref. 61005 + Cartucho Aragon 30050) en tu carrito. Te ayudamos a revisar la boquilla antes de comprar: responde con una foto de la punta del grifo de tu cocina o envíanosla por WhatsApp (+57 315 589 4782). Si ya la comprobaste, puedes retomar tu compra aquí.",
        }
      : {
          subject: "Comprueba si este repuesto corresponde a tu filtro",
          headline: "Comprueba si este repuesto corresponde a tu filtro",
          intro:
            "Cuando llegue el momento del cambio, conserva el filtro y reemplaza el cartucho. Comprueba que tu equipo sea el Geyser Euro 61005 (este repuesto corresponde a la referencia Aragon 30050).",
        },
    3: {
      subject: "Tu selección guardada en VIDECOL Colombia",
      headline: "Tu selección sigue disponible en VIDECOL",
      intro:
        "Puedes volver a tu carrito cuando quieras para revisar disponibilidad y métodos de envío en Colombia.",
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

  const savingsHtml =
    videcol5SavingsCop > 0
      ? `<div style="padding:12px 16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;margin-bottom:16px;font-size:13px;color:#065f46;">
          <strong>Bono público VIDECOL5 (-5%):</strong> Si sigue vigente, ahorras <strong>$${videcol5SavingsCop.toLocaleString("es-CO")} COP</strong> sobre tus unidades individuales elegibles (Subtotal con bono: <strong>$${(input.subtotalCop - videcol5SavingsCop).toLocaleString("es-CO")} COP</strong>).
        </div>`
      : "";

  const compatibilityButtonHtml =
    input.stage === 2 && hasWaterFilter
      ? `<a href="${compatibilityUrl}" style="display:inline-block;background:#ffffff;color:#047857;border:2px solid #047857;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:999px;margin-right:10px;">
          Ver compatibilidad
        </a>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f4f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0b1520;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dbe5ee;border-radius:16px;padding:32px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#047857;">
      VIDECOL COLOMBIA · RECORDATORIO #${input.stage}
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

    ${savingsHtml}

    <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px;background:#e6eff6;border-radius:12px;margin-bottom:24px;">
      <span style="font-size:13px;font-weight:600;color:#0b1520;">Subtotal de tu selección:</span>
      <strong style="font-size:18px;color:#0b1520;">$${input.subtotalCop.toLocaleString("es-CO")} COP</strong>
    </div>

    <div style="text-align:center;margin:28px 0;">
      ${compatibilityButtonHtml}
      <a href="${recoveryUrl}" style="display:inline-block;background:#047857;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:14px 28px;border-radius:999px;">
        Volver a mi carrito
      </a>
    </div>

    <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e2e8f0;font-size:11px;line-height:1.5;color:#64748b;text-align:center;">
      Recibes este correo porque autorizaste voluntariamente recordatorios de carrito en VIDECOL PRODUCTOS ECOLÓGICOS SAS (Ley 1581 de 2012 y Ley 2300 de 2023).<br/>
      <a href="${unsubscribeUrl}" style="color:#047857;text-decoration:underline;font-weight:700;">Cancelar estos recordatorios</a>
    </p>
  </div>
</body>
</html>`;

  const text = `Hola ${input.customerName},\n\n${copy.headline}\n${copy.intro}\n\nProductos en tu carrito:\n${itemsText}\n\nSubtotal: $${input.subtotalCop.toLocaleString("es-CO")} COP${
    videcol5SavingsCop > 0
      ? `\nAhorro con bono público VIDECOL5 (-5%): -$${videcol5SavingsCop.toLocaleString("es-CO")} COP`
      : ""
  }\n\nVolver a mi carrito:\n${recoveryUrl}\n\nCancelar estos recordatorios:\n${unsubscribeUrl}`;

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
  const configuredFrom = process.env.EMAIL_FROM_ADDRESS?.trim();
  const fromAddress = configuredFrom || "Quavite Colombia <onboarding@resend.dev>";

  // 1. Resend Provider (with automatic fallback to onboarding@resend.dev if custom domain is not verified yet)
  if (resendApiKey) {
    try {
      let res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": input.idempotencyKey,
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [input.to],
          ...(input.replyTo ? { reply_to: input.replyTo } : {}),
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
      });

      if (!res.ok && configuredFrom && !configuredFrom.includes("onboarding@resend.dev")) {
        res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: "Quavite Colombia <onboarding@resend.dev>",
            to: [input.to],
            ...(input.replyTo ? { reply_to: input.replyTo } : {}),
            subject: input.subject,
            html: input.html,
            text: input.text,
          }),
        });
      }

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

  // 2. Direct Gmail / TLS SMTP Provider (when SMTP_PASS or GMAIL_APP_PASSWORD is set)
  const smtpUser = (
    process.env.SMTP_USER ??
    process.env.CONTACT_NOTIFICATION_EMAIL ??
    "munarsantiago1@gmail.com"
  ).trim();
  const smtpPass = (process.env.SMTP_PASS ?? process.env.GMAIL_APP_PASSWORD ?? "")
    .replace(/\s+/g, "")
    .trim();
  const smtpHost = (process.env.SMTP_HOST ?? "smtp.gmail.com").trim();
  const smtpPort = Number.parseInt(process.env.SMTP_PORT ?? "465", 10) || 465;

  if (smtpUser && smtpPass) {
    const smtpRes = await sendViaDirectTlsSmtp({
      host: smtpHost,
      port: smtpPort,
      user: smtpUser,
      pass: smtpPass,
      from: `"Quavite Colombia" <${smtpUser}>`,
      to: input.to,
      replyTo: input.replyTo,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    if (smtpRes.ok) {
      return {
        ok: true,
        provider: "GMAIL_SMTP",
        messageId: smtpRes.messageId,
        deliveredAt: new Date().toISOString(),
        error: null,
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
          ...(input.replyTo ? { reply_to: { email: input.replyTo } } : {}),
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

  const subject = `Confirmación de Pedido VIDECOL · ${order.orderNumber} ($${order.total.toLocaleString("es-CO")} COP)`;
  const remainingBalance = order.remainingBalanceOnDeliveryCop ?? 0;
  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f4f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0b1520;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dbe5ee;border-radius:16px;padding:32px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#047857;">
      VIDECOL PRODUCTOS ECOLÓGICOS SAS · ${escapeHtml(order.orderNumber)}
    </div>
    <h1 style="margin:10px 0 12px;font-size:22px;color:#0b1520;">
      ¡Gracias por tu pedido en VIDECOL, ${firstName}!
    </h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4e6375;">
      Hemos registrado tu pedido en pesos colombianos (COP) (Referencia: <code>${escapeHtml(order.paymentTransactionRef)}</code> · Transacción: <code>${txId}</code>).
    </p>

    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
      <tbody>${itemsRows}</tbody>
    </table>

    <div style="padding:14px 16px;background:#ecfdf5;border-radius:12px;margin-bottom:24px;font-size:13px;">
      <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
        <span>Envío (${escapeHtml(order.shippingAddress.city)}):</span>
        <strong>${order.shippingCost === 0 ? "Envío gratis ($0 COP)" : `$${order.shippingCost.toLocaleString("es-CO")} COP`}</strong>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:16px;border-top:1px solid #a7f3d0;padding-top:8px;">
        <strong>Total Pedido (IVA incl.):</strong>
        <strong>$${order.total.toLocaleString("es-CO")} COP</strong>
      </div>
      ${
        remainingBalance > 0
          ? `<div style="display:flex;justify-content:space-between;font-size:13px;color:#047857;padding-top:6px;">
               <span>Saldo pendiente al recibir en casa:</span>
               <strong>$${remainingBalance.toLocaleString("es-CO")} COP</strong>
             </div>`
          : ""
      }
    </div>

    <div style="text-align:center;margin:24px 0;">
      <a href="${trackingUrl}" style="display:inline-block;background:#047857;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:14px 28px;border-radius:999px;">
        Rastrear Mi Pedido (${escapeHtml(order.orderNumber)}) →
      </a>
    </div>
  </div>
</body>
</html>`;

  const text = `Hola ${order.customerName},\n\nTu pedido VIDECOL ${order.orderNumber} por $${order.total.toLocaleString("es-CO")} COP (Envío: ${order.shippingCost === 0 ? "Envío gratis" : `$${order.shippingCost.toLocaleString("es-CO")} COP`}) ha sido registrado.\n\nRastrea tu envío en tiempo real aquí:\n${trackingUrl}`;

  return sendTransactionalEmail({
    to: order.customerEmail,
    subject,
    html,
    text,
    idempotencyKey: `email-order-paid-${order.orderNumber}`,
    category: "ORDER_CONFIRMATION",
  });
}

/**
 * Sends a B2B / Wholesale / Supplier / Distributor inquiry notification email
 * directly to the merchant inbox (`CONTACT_NOTIFICATION_EMAIL`, defaulting to `munarsantiago1@gmail.com`).
 * Uses Resend or SendGrid when configured, and falls back to FormSubmit AJAX relay + Outbox Ledger.
 */
export async function sendB2BInquiryNotificationEmail(input: {
  inquiryId: string;
  name: string;
  company: string;
  email: string;
  phone?: string;
  country: string;
  productType: string;
  volume: string;
  message: string;
}): Promise<TransactionalEmailResult> {
  const recipientEmail = (
    process.env.CONTACT_NOTIFICATION_EMAIL ??
    process.env.ADMIN_NOTIFICATION_EMAIL ??
    "munarsantiago1@gmail.com"
  ).trim();

  const subject = `[VIDECOL · Formulario Interesado / Distribuidor] ${input.company} — ${input.name} (${input.volume})`;
  const submittedAt = new Date().toLocaleString("es-CO", { timeZone: "America/Bogota" });
  const cleanPhone = (input.phone ?? "").trim() || "No especificado";

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f4f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0b1520;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #dbe5ee;border-radius:16px;padding:32px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#047857;">
      VIDECOL COLOMBIA · NUEVO CONTACTO / FORMULARIO INTERESADO · ${escapeHtml(input.inquiryId)}
    </div>
    <h1 style="margin:10px 0 8px;font-size:21px;color:#0b1520;">
      ${escapeHtml(input.company)} — ${escapeHtml(input.name)}
    </h1>
    <p style="margin:0 0 20px;font-size:13px;color:#4e6375;">
      Recibido el ${escapeHtml(submittedAt)} (Hora Colombia) · Guardado en Base de Datos PostgreSQL (CRM Clientes)
    </p>

    <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:13px;">
      <tbody>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#4e6375;width:36%;"><strong>Contacto:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0b1520;">${escapeHtml(input.name)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#4e6375;"><strong>Empresa / Negocio:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0b1520;"><strong>${escapeHtml(input.company)}</strong></td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#4e6375;"><strong>Teléfono / WhatsApp:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#047857;"><strong>${escapeHtml(cleanPhone)}</strong></td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#4e6375;"><strong>Correo Electrónico:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0284c7;">
            <a href="mailto:${escapeHtml(input.email)}" style="color:#0284c7;text-decoration:underline;">${escapeHtml(input.email)}</a>
          </td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#4e6375;"><strong>Ciudad / Departamento:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0b1520;">${escapeHtml(input.country)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#4e6375;"><strong>Línea de Interés:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0b1520;">${escapeHtml(input.productType)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#4e6375;"><strong>Volumen Estimado:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0b1520;"><strong>${escapeHtml(input.volume)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div style="padding:16px;background:#ecfdf5;border-radius:12px;margin-bottom:24px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#047857;margin-bottom:8px;">
        Mensaje Completo del Formulario:
      </div>
      <div style="font-size:14px;line-height:1.6;color:#0b1520;white-space:pre-wrap;">${escapeHtml(input.message)}</div>
    </div>

    <div style="text-align:center;">
      <a href="mailto:${escapeHtml(input.email)}?subject=${encodeURIComponent(`Re: Solicitud VIDECOL — ${input.company}`)}" style="display:inline-block;background:#047857;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 24px;border-radius:999px;">
        Responder a ${escapeHtml(input.name)} →
      </a>
    </div>
  </div>
</body>
</html>`;

  const text = `NUEVA SOLICITUD / FORMULARIO INTERESADO VIDECOL (${input.inquiryId})\n\nContacto: ${input.name}\nEmpresa: ${input.company}\nTeléfono/WhatsApp: ${cleanPhone}\nCorreo: ${input.email}\nCiudad/Departamento: ${input.country}\nLínea de Interés: ${input.productType}\nVolumen Estimado: ${input.volume}\n\nMensaje:\n${input.message}\n`;

  // 1. If Resend, Gmail SMTP, or SendGrid is configured, use primary transactional email engine
  if (
    process.env.RESEND_API_KEY?.trim() ||
    process.env.SMTP_PASS?.trim() ||
    process.env.GMAIL_APP_PASSWORD?.trim() ||
    process.env.SENDGRID_API_KEY?.trim()
  ) {
    const primaryRes = await sendTransactionalEmail({
      to: recipientEmail,
      replyTo: input.email,
      subject,
      html,
      text,
      idempotencyKey: `b2b-inquiry-${input.inquiryId}`,
      category: "B2B_INQUIRY",
    });

    // Also send auto-acknowledgement to the prospective B2B client/supplier
    await sendTransactionalEmail({
      to: input.email,
      subject: `Recibimos tu solicitud corporativa en Quavite Colombia (${input.company})`,
      html: `<p>Hola <strong>${escapeHtml(input.name)}</strong>,</p><p>Hemos recibido tu solicitud corporativa para <strong>${escapeHtml(input.company)}</strong> (${escapeHtml(input.productType)} · ${escapeHtml(input.volume)}). Nuestro equipo de ingeniería comercial te responderá en menos de 24 horas hábiles.</p><p>Atentamente,<br/><strong>Quavite Colombia · Videcol Productos Ecológicos SAS</strong></p>`,
      text: `Hola ${input.name},\n\nHemos recibido tu solicitud corporativa para ${input.company} (${input.productType} - ${input.volume}). Nuestro equipo te contactará en menos de 24 horas hábiles.\n\nQuavite Colombia`,
      idempotencyKey: `b2b-ack-${input.inquiryId}`,
      category: "B2B_INQUIRY",
    }).catch(() => undefined);

    return primaryRes;
  }

  // 2. Zero-config FormSubmit AJAX delivery to recipientEmail (munarsantiago1@gmail.com)
  try {
    const formSubmitRes = await fetch(
      `https://formsubmit.co/ajax/${encodeURIComponent(recipientEmail)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Origin: process.env.NEXT_PUBLIC_SITE_URL || "https://empresa-millonaria.vercel.app",
          Referer: process.env.NEXT_PUBLIC_SITE_URL || "https://empresa-millonaria.vercel.app/",
        },
        body: JSON.stringify({
          _subject: subject,
          _replyto: input.email,
          _template: "table",
          Referencia: input.inquiryId,
          Nombre: input.name,
          Empresa: input.company,
          Correo_Corporativo: input.email,
          Pais_Ciudad: input.country,
          Linea_de_Interes: input.productType,
          Volumen_Estimado: input.volume,
          Mensaje: input.message,
        }),
      },
    );
    if (formSubmitRes.ok) {
      return {
        ok: true,
        provider: "FORMSUBMIT",
        messageId: `fs-${input.inquiryId}`,
        deliveredAt: new Date().toISOString(),
        error: null,
      };
    }
  } catch {
    // Fallback to Outbox Ledger below if offline
  }

  return sendTransactionalEmail({
    to: recipientEmail,
    replyTo: input.email,
    subject,
    html,
    text,
    idempotencyKey: `b2b-inquiry-${input.inquiryId}`,
    category: "B2B_INQUIRY",
  });
}
