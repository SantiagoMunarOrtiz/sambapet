import { NextResponse, type NextRequest } from "next/server";
import { unsubscribeFromCartRecovery } from "@/lib/commerce/abandoned-carts";
import { checkEndpointRateLimit, extractTrustedClientIp } from "@/lib/commerce/auth";

/**
 * Unsubscribe endpoint for abandoned-cart recovery emails (`/api/v1/cart/unsubscribe?email=...&token=...`).
 */
export async function GET(req: NextRequest) {
  const clientIp = extractTrustedClientIp(req.headers);
  const rateCheck = checkEndpointRateLimit(`cart-unsub:${clientIp}`, 30, 60_000);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Demasiadas solicitudes de baja. Intenta de nuevo en ${rateCheck.retryAfterSeconds} segundos.`,
      },
      { status: 429 },
    );
  }

  const email = req.nextUrl.searchParams.get("email")?.trim() ?? "";
  const token = req.nextUrl.searchParams.get("token")?.trim() ?? "";

  const result = await unsubscribeFromCartRecovery({ email, token });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error ?? "No se pudo procesar la baja." },
      { status: 400 },
    );
  }

  if (req.headers.get("accept")?.includes("application/json")) {
    return NextResponse.json({
      ok: true,
      message: "Tu correo ha sido dado de baja de los recordatorios de carrito abandonado de Samba Pet.",
    });
  }

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /><title>Suscripción Cancelada · Samba Pet</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#fff8f0;color:#192b46;padding:48px 16px;text-align:center;">
  <div style="max-width:460px;margin:0 auto;background:#ffffff;border:1px solid rgba(25,43,70,0.14);border-radius:16px;padding:32px;">
    <img src="/brand/logo.png" alt="Samba Pet" width="56" height="56" style="border-radius:999px;margin-bottom:12px;" />
    <h1 style="font-size:20px;margin:0 0 12px;color:#192b46;">Preferencias Actualizadas · Samba Pet</h1>
    <p style="font-size:14px;color:#273447;line-height:1.6;">
      Hemos cancelado el envío de recordatorios de carrito abandonado para tu correo electrónico en SAMBA PET S.A.S.
    </p>
    <a href="/products" style="display:inline-block;margin-top:20px;background:#b94417;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:999px;font-size:13px;font-weight:700;">
      Ver productos para perros
    </a>
  </div>
</body>
</html>`;

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
