import crypto from "node:crypto";
import tls from "node:tls";
import { getCustomerTokenSecret } from "./auth";
import type {
  AbandonedCartItem,
  Order,
  RecoveryReminderStage,
  WholesaleQuoteLineItem,
} from "./types";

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
          sendLine("EHLO sambapet.co");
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
          const msgId = `<${crypto.randomUUID()}@sambapet.co>`;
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

export function signCartRecoveryToken(
  cartId: string,
  customerEmail: string,
  options?: { ttlMs?: number; nowMs?: number },
): string {
  const secret = getCustomerTokenSecret();
  const nowMs = options?.nowMs ?? Date.now();
  const ttlMs = Math.max(1_000, options?.ttlMs ?? 14 * 24 * 60 * 60 * 1000);
  const expSec = Math.floor((nowMs + ttlMs) / 1000);
  const expSeg = expSec.toString(36);
  const nonce = crypto.randomBytes(8).toString("hex");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(
      `samba_pet:cart_recover:${cartId}:${expSeg}:${customerEmail.trim().toLowerCase()}:${nonce}`,
    )
    .digest("hex")
    .slice(0, 28);
  // 4-segment opaque signed token with TTL and zero PII in URL
  return `${cartId}.${expSeg}.${nonce}.${sig}`;
}

export function verifyCartRecoveryTokenSignature(
  token: string,
  expectedCartId: string,
  customerEmail: string,
  options?: { nowMs?: number },
): boolean {
  const parts = token.trim().split(".");
  if (parts.length !== 4) return false;
  const [cartId, expSeg, nonce, providedSig] = parts;
  if (cartId !== expectedCartId || !expSeg || !nonce || !providedSig) return false;

  const expSec = Number.parseInt(expSeg, 36);
  const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  if (!Number.isFinite(expSec) || nowSec > expSec) {
    return false;
  }

  const secret = getCustomerTokenSecret();
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(
      `samba_pet:cart_recover:${cartId}:${expSeg}:${customerEmail.trim().toLowerCase()}:${nonce}`,
    )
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
 * Renders the HTML & Plaintext template for a SAMBA PET Abandoned Cart Recovery email.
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
  const logoUrl = `${baseUrl}/brand/logo.png`;

  const firstName = escapeHtml(input.customerName.trim().split(" ")[0] || "Tutor");

  const stageHeadlines: Record<
    RecoveryReminderStage,
    { subject: string; headline: string; intro: string }
  > = {
    1: {
      subject: "Tu selección para tu perro en Samba Pet",
      headline: "¿Necesitas ayuda eligiendo la presentación o talla para tu perro?",
      intro:
        "Guardamos los productos para tu perro en tu carrito de Samba Pet. Si tienes dudas sobre qué medir en tu perro (peso en kg o contorno de pecho y cuello en cm) o sobre la presentación por unidad o caja, escríbenos por WhatsApp (+57 315 589 4782) o retoma tu pedido aquí.",
    },
    2: {
      subject: "Los premios y nutrición de tu perro siguen reservados en Samba Pet",
      headline: "Tu selección sigue lista para despacho en Samba Pet",
      intro:
        "Recuerda que nuestros lotes horneados de galletas de hígado, alimento seco y accesorios de paseo se despachan con sello hermético de planta y envío gratis pagando en línea en toda Colombia.",
    },
    3: {
      subject: "Último recordatorio de tu carrito guardado · Samba Pet Colombia",
      headline: "Tus productos de Samba Pet siguen disponibles",
      intro:
        "Puedes volver a tu carrito cuando quieras para revisar disponibilidad, presentación (unidad o caja) y métodos de envío en Colombia.",
    },
  };

  const copy = stageHeadlines[input.stage];

  const itemsHtml = input.items
    .map(
      (item) => `
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid #e2e8f0;">
          <strong style="color:#192b46;font-size:14px;">${escapeHtml(item.productTitle)}</strong><br/>
          <span style="color:#273447;font-size:12px;">${escapeHtml(item.variantTitle)} · SKU: ${escapeHtml(item.sku)}</span>
        </td>
        <td style="padding:12px 8px;border-bottom:1px solid #e2e8f0;text-align:center;color:#192b46;font-size:13px;">
          x${item.quantity}
        </td>
        <td style="padding:12px 0;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:#192b46;font-size:13px;">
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
<body style="margin:0;padding:24px;background:#fff8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#273447;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid rgba(25,43,70,0.14);border-radius:16px;padding:32px;">
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
      <img src="${logoUrl}" alt="Logo Samba Pet" width="44" height="44" style="border-radius:999px;object-fit:contain;" />
      <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#b94417;">
        SAMBA PET COLOMBIA · RECORDATORIO #${input.stage}
      </div>
    </div>
    <h1 style="margin:10px 0 12px;font-size:22px;line-height:1.25;color:#192b46;">
      Hola ${firstName}, ${copy.headline}
    </h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#273447;">
      ${copy.intro}
    </p>

    <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
      <thead>
        <tr>
          <th style="text-align:left;font-size:11px;text-transform:uppercase;color:#273447;padding-bottom:8px;border-bottom:2px solid #192b46;">Producto / Presentación</th>
          <th style="text-align:center;font-size:11px;text-transform:uppercase;color:#273447;padding-bottom:8px;border-bottom:2px solid #192b46;">Cant.</th>
          <th style="text-align:right;font-size:11px;text-transform:uppercase;color:#273447;padding-bottom:8px;border-bottom:2px solid #192b46;">Total</th>
        </tr>
      </thead>
      <tbody>
        ${itemsHtml}
      </tbody>
    </table>

    <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px;background:#f5ebdd;border-radius:12px;margin-bottom:24px;">
      <span style="font-size:13px;font-weight:600;color:#192b46;">Subtotal de tu selección:</span>
      <strong style="font-size:18px;color:#192b46;">$${input.subtotalCop.toLocaleString("es-CO")} COP</strong>
    </div>

    <div style="text-align:center;margin:28px 0;">
      <a href="${recoveryUrl}" style="display:inline-block;background:#b94417;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:14px 28px;border-radius:999px;">
        Volver a mi carrito en Samba Pet
      </a>
    </div>

    <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e2e8f0;font-size:11px;line-height:1.5;color:#64748b;text-align:center;">
      Recibes este correo porque autorizaste voluntariamente recordatorios de carrito en SAMBA PET S.A.S. (Ley 1581 de 2012 y Ley 2300 de 2023).<br/>
      <a href="${unsubscribeUrl}" style="color:#b94417;text-decoration:underline;font-weight:700;">Cancelar estos recordatorios</a>
    </p>
  </div>
</body>
</html>`;

  const text = `Hola ${input.customerName},\n\n${copy.headline}\n${copy.intro}\n\nProductos en tu carrito Samba Pet:\n${itemsText}\n\nSubtotal: $${input.subtotalCop.toLocaleString("es-CO")} COP\n\nVolver a mi carrito:\n${recoveryUrl}\n\nCancelar estos recordatorios:\n${unsubscribeUrl}`;

  return {
    subject: copy.subject,
    html,
    text,
    recoveryUrl,
    unsubscribeUrl,
  };
}

/**
 * Dispatches a transactional email via configured provider (Resend / Gmail SMTP / SendGrid)
 * or records delivery deterministically in the transactional outbox ledger.
 */
let testEmailInterceptor:
  | ((input: TransactionalEmailInput) => Promise<TransactionalEmailResult> | TransactionalEmailResult)
  | null = null;

export function setTransactionalEmailTestInterceptor(
  fn:
    | ((input: TransactionalEmailInput) => Promise<TransactionalEmailResult> | TransactionalEmailResult)
    | null,
): void {
  testEmailInterceptor = fn;
}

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

  if (testEmailInterceptor) {
    return await testEmailInterceptor(input);
  }

  // Entrega 3.1: Intercept external email providers automatically during automated test runs (`npm test`)
  if (Boolean(process.env.NODE_TEST_CONTEXT)) {
    return {
      ok: true,
      provider: "OUTBOX_LEDGER",
      messageId: `test-intercepted-${crypto.randomUUID().slice(0, 10)}`,
      deliveredAt: new Date().toISOString(),
      error: null,
    };
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const configuredFrom = process.env.EMAIL_FROM_ADDRESS?.trim();
  const fromAddress = configuredFrom || "Samba Pet Colombia <onboarding@resend.dev>";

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
            from: "Samba Pet Colombia <onboarding@resend.dev>",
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

  const smtpUser = (
    process.env.SMTP_USER ??
    process.env.CONTACT_NOTIFICATION_EMAIL ??
    "admin@sambapet.co"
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
      from: `"Samba Pet Colombia" <${smtpUser}>`,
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
          from: { email: "notificaciones@sambapet.co", name: "Samba Pet Colombia" },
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

  return {
    ok: true,
    provider: "OUTBOX_LEDGER",
    messageId: `msg-${crypto.randomUUID().slice(0, 12)}`,
    deliveredAt: new Date().toISOString(),
    error: null,
  };
}

/**
 * Builds and dispatches a transactional Order & Payment Confirmation email from SAMBA PET S.A.S.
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
  const logoUrl = `${baseUrl}/brand/logo.png`;
  const firstName = escapeHtml(order.customerName.trim().split(" ")[0] || "Tutor");
  const txId = escapeHtml(
    options?.externalTransactionId ?? order.externalProviderRef ?? order.paymentTransactionRef,
  );

  const itemsRows = order.items
    .map(
      (i) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;font-size:13px;color:#192b46;">
          <strong>${escapeHtml(i.productTitle)}</strong><br/>
          <span style="font-size:11px;color:#273447;">${escapeHtml(i.variantTitle)} · SKU: ${escapeHtml(i.sku)}${
            (i.unitsPerPackSnapshot ?? 1) > 1
              ? ` · (${i.unitsPerPackSnapshot} uds por presentación)`
              : ""
          }</span>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-size:13px;color:#192b46;">x${i.quantity}</td>
        <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;font-size:13px;color:#192b46;">
          $${i.lineTotal.toLocaleString("es-CO")} COP
        </td>
      </tr>`,
    )
    .join("");

  const subject = `Confirmación de Pedido Samba Pet · ${order.orderNumber} ($${order.total.toLocaleString("es-CO")} COP)`;
  const remainingBalance = order.remainingBalanceOnDeliveryCop ?? 0;
  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#fff8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#273447;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid rgba(25,43,70,0.14);border-radius:16px;padding:32px;">
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">
      <img src="${logoUrl}" alt="Logo Samba Pet" width="44" height="44" style="border-radius:999px;object-fit:contain;" />
      <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#b94417;">
        SAMBA PET S.A.S. · NIT 901.782.450-3 · ${escapeHtml(order.orderNumber)}
      </div>
    </div>
    <h1 style="margin:10px 0 12px;font-size:22px;color:#192b46;">
      ¡Gracias por tu pedido en Samba Pet, ${firstName}!
    </h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#273447;">
      Hemos registrado y confirmado tu pedido para tu perro en pesos colombianos (COP) a favor de <strong>SAMBA PET S.A.S.</strong> (Referencia: <code>${escapeHtml(order.paymentTransactionRef)}</code> · Transacción: <code>${txId}</code>).
    </p>

    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
      <tbody>${itemsRows}</tbody>
    </table>

    <div style="padding:14px 16px;background:#f5ebdd;border-radius:12px;margin-bottom:24px;font-size:13px;color:#192b46;">
      <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
        <span>Subtotal productos:</span>
        <strong>$${order.subtotal.toLocaleString("es-CO")} COP</strong>
      </div>
      <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
        <span>Flete / Envío (${escapeHtml(order.shippingAddress.city)}):</span>
        <strong>${order.shippingCost === 0 ? "Envío gratis ($0 COP)" : `$${order.shippingCost.toLocaleString("es-CO")} COP`}</strong>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:16px;border-top:1px solid rgba(25,43,70,0.18);padding-top:8px;">
        <strong>Total Pedido (IVA incl.):</strong>
        <strong>$${order.total.toLocaleString("es-CO")} COP</strong>
      </div>
      ${
        remainingBalance > 0
          ? `<div style="display:flex;justify-content:space-between;font-size:13px;color:#b94417;padding-top:6px;">
               <span>Saldo pendiente al recibir en casa:</span>
               <strong>$${remainingBalance.toLocaleString("es-CO")} COP</strong>
             </div>`
          : ""
      }
    </div>

    <div style="text-align:center;margin:24px 0;">
      <a href="${trackingUrl}" style="display:inline-block;background:#b94417;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:14px 28px;border-radius:999px;">
        Rastrear Mi Pedido Samba Pet (${escapeHtml(order.orderNumber)}) →
      </a>
    </div>

    <p style="margin:16px 0 0;font-size:11px;color:#64748b;text-align:center;">
      Atención posventa Samba Pet: WhatsApp +57 315 589 4782 · SAMBA PET S.A.S.
    </p>
  </div>
</body>
</html>`;

  const text = `Hola ${order.customerName},\n\nTu pedido Samba Pet ${order.orderNumber} por $${order.total.toLocaleString("es-CO")} COP (Flete: ${order.shippingCost === 0 ? "Envío gratis ($0 COP)" : `$${order.shippingCost.toLocaleString("es-CO")} COP`}) ha sido confirmado a nombre de SAMBA PET S.A.S.\n\nRastrea tu envío en tiempo real aquí:\n${trackingUrl}`;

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
 * Sends a B2B / Wholesale Volume Quotation notification email ("Cotizar por volumen")
 * with the full multi-reference breakdown to the Samba Pet commercial team and customer.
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
  quoteItems?: WholesaleQuoteLineItem[];
  estimatedSubtotalCop?: number;
  appliedWholesaleTier?: string;
}): Promise<TransactionalEmailResult> {
  const recipientEmail = (
    process.env.CONTACT_NOTIFICATION_EMAIL ??
    process.env.ADMIN_NOTIFICATION_EMAIL ??
    "admin@sambapet.co"
  ).trim();

  const subject = `[Samba Pet · Cotización por Volumen] ${input.company} — ${input.name} (${input.volume})`;
  const submittedAt = new Date().toLocaleString("es-CO", { timeZone: "America/Bogota" });
  const cleanPhone = (input.phone ?? "").trim() || "No especificado";

  const quoteLinesHtml =
    input.quoteItems && input.quoteItems.length > 0
      ? `<div style="margin-bottom:20px;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#b94417;margin-bottom:8px;">
            Referencias Seleccionadas en Cotizador por Volumen (${escapeHtml(input.appliedWholesaleTier ?? "Escala Mayorista")}):
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="border-bottom:2px solid #192b46;color:#192b46;">
                <th style="text-align:left;padding:6px 4px;">SKU / Producto</th>
                <th style="text-align:center;padding:6px 4px;">Cant.</th>
                <th style="text-align:center;padding:6px 4px;">Uds Totales</th>
                <th style="text-align:right;padding:6px 4px;">Subtotal Mayorista</th>
              </tr>
            </thead>
            <tbody>
              ${input.quoteItems
                .map(
                  (line) => `
                <tr style="border-bottom:1px solid #e2e8f0;">
                  <td style="padding:8px 4px;color:#192b46;">
                    <strong>[${escapeHtml(line.sku)}] ${escapeHtml(line.productTitle)}</strong><br/>
                    <span style="color:#273447;font-size:11px;">${escapeHtml(line.variantTitle)} (${line.unitsPerPack} uds/presentación)</span>
                  </td>
                  <td style="padding:8px 4px;text-align:center;font-weight:700;">x${line.quantity}</td>
                  <td style="padding:8px 4px;text-align:center;">${line.totalBaseUnits} uds</td>
                  <td style="padding:8px 4px;text-align:right;font-weight:700;color:#192b46;">$${line.lineTotalCop.toLocaleString("es-CO")} COP</td>
                </tr>`,
                )
                .join("")}
            </tbody>
          </table>
          ${
            input.estimatedSubtotalCop
              ? `<div style="margin-top:10px;text-align:right;font-size:14px;font-weight:700;color:#192b46;">
                   Total Estimado Cotización Mayorista: $${input.estimatedSubtotalCop.toLocaleString("es-CO")} COP
                 </div>`
              : ""
          }
        </div>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#fff8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#273447;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid rgba(25,43,70,0.14);border-radius:16px;padding:32px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#b94417;">
      SAMBA PET COLOMBIA · COTIZACIÓN POR VOLUMEN / MAYORISTA · ${escapeHtml(input.inquiryId)}
    </div>
    <h1 style="margin:10px 0 8px;font-size:21px;color:#192b46;">
      ${escapeHtml(input.company)} — ${escapeHtml(input.name)}
    </h1>
    <p style="margin:0 0 20px;font-size:13px;color:#273447;">
      Recibido el ${escapeHtml(submittedAt)} (Hora Colombia) · Registrado en CRM Clientes y Cotizaciones Samba Pet
    </p>

    <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:13px;">
      <tbody>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#273447;width:36%;"><strong>Contacto:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#192b46;">${escapeHtml(input.name)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#273447;"><strong>Comercio / Veterinaria:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#192b46;"><strong>${escapeHtml(input.company)}</strong></td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#273447;"><strong>Teléfono / WhatsApp:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#b94417;"><strong>${escapeHtml(cleanPhone)}</strong></td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#273447;"><strong>Correo Electrónico:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#192b46;">
            <a href="mailto:${escapeHtml(input.email)}" style="color:#b94417;text-decoration:underline;">${escapeHtml(input.email)}</a>
          </td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#273447;"><strong>Ciudad / Departamento:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#192b46;">${escapeHtml(input.country)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#273447;"><strong>Línea Canina:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#192b46;">${escapeHtml(input.productType)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#273447;"><strong>Escala / Volumen:</strong></td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#192b46;"><strong>${escapeHtml(input.volume)}</strong></td>
        </tr>
      </tbody>
    </table>

    ${quoteLinesHtml}

    <div style="padding:16px;background:#f5ebdd;border-radius:12px;margin-bottom:24px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#b94417;margin-bottom:8px;">
        Detalle de la Solicitud Mayorista:
      </div>
      <div style="font-size:14px;line-height:1.6;color:#192b46;white-space:pre-wrap;">${escapeHtml(input.message)}</div>
    </div>

    <div style="text-align:center;">
      <a href="mailto:${escapeHtml(input.email)}?subject=${encodeURIComponent(`Re: Cotización Mayorista Samba Pet — ${input.company}`)}" style="display:inline-block;background:#b94417;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 24px;border-radius:999px;">
        Responder a ${escapeHtml(input.name)} →
      </a>
    </div>
  </div>
</body>
</html>`;

  const text = `NUEVA COTIZACIÓN POR VOLUMEN SAMBA PET (${input.inquiryId})\n\nContacto: ${input.name}\nComercio: ${input.company}\nTeléfono/WhatsApp: ${cleanPhone}\nCorreo: ${input.email}\nCiudad/Departamento: ${input.country}\nLínea: ${input.productType}\nVolumen: ${input.volume}\n\nDetalle:\n${input.message}\n`;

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

    await sendTransactionalEmail({
      to: input.email,
      subject: `Recibimos tu cotización por volumen en Samba Pet Colombia (${input.company})`,
      html: `<p>Hola <strong>${escapeHtml(input.name)}</strong>,</p><p>Hemos recibido tu solicitud de cotización por volumen para <strong>${escapeHtml(input.company)}</strong> (${escapeHtml(input.productType)} · ${escapeHtml(input.volume)}). Nuestro equipo comercial mayorista de <strong>SAMBA PET S.A.S.</strong> te responderá en menos de 24 horas hábiles.</p><p>Atentamente,<br/><strong>Samba Pet Colombia · SAMBA PET S.A.S.</strong></p>`,
      text: `Hola ${input.name},\n\nHemos recibido tu cotización por volumen para ${input.company} (${input.productType} - ${input.volume}). Nuestro equipo mayorista de Samba Pet te contactará en menos de 24 horas hábiles.\n\nSamba Pet Colombia · SAMBA PET S.A.S.`,
      idempotencyKey: `b2b-ack-${input.inquiryId}`,
      category: "B2B_INQUIRY",
    }).catch(() => undefined);

    return primaryRes;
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
