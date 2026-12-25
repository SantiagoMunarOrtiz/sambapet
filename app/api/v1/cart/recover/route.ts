import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { restoreAbandonedCartByToken } from "@/lib/commerce/abandoned-carts";
import { checkEndpointRateLimit, extractTrustedClientIp } from "@/lib/commerce/auth";

const DEV_CART_COOKIE = "sambapet_dev_cart_v1";

/**
 * Restores an abandoned cart using its cryptographic recovery token (`GET /api/v1/cart/recover?token=...`).
 * Sets the restored items into the active `sambapet_dev_cart_v1` httpOnly cookie and either returns JSON
 * or redirects to `/checkout`.
 */
export async function GET(req: NextRequest) {
  const clientIp = extractTrustedClientIp(req.headers);
  const rateCheck = checkEndpointRateLimit(`cart-recover:${clientIp}`, 30, 60_000);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Demasiados intentos de recuperación de carrito. Intenta de nuevo en ${rateCheck.retryAfterSeconds} segundos.`,
      },
      { status: 429 },
    );
  }

  const token = req.nextUrl.searchParams.get("token")?.trim() ?? "";
  const result = await restoreAbandonedCartByToken(token);

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }

  const devLines = result.cart.items.map((item) => ({
    m: item.variantId,
    q: item.quantity,
  }));

  const store = await cookies();
  store.set(DEV_CART_COOKIE, JSON.stringify(devLines), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });

  if (req.headers.get("accept")?.includes("application/json")) {
    return NextResponse.json({
      ok: true,
      cart: {
        id: result.cart.id,
        status: result.cart.status,
        items: result.cart.items,
        subtotalCop: result.cart.subtotalCop,
        totalQuantity: result.cart.totalQuantity,
        recoveredAt: result.cart.recoveredAt,
      },
    });
  }

  return NextResponse.redirect(new URL("/checkout", req.url));
}
