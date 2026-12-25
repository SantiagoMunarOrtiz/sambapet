"use server";

import { cookies, headers } from "next/headers";
import { commerceDb } from "@/lib/commerce/db";
import {
  getVariantAvailableStock,
  isRetiredOrBlockedPresentation,
  mapEnterpriseProductToStorefrontProduct,
  validateCartLinesSharedComponentStock,
} from "@/lib/commerce/engine";
import { isShopifyConfigured, storefrontFetch } from "@/lib/shopify/client";
import {
  CART_BUYER_IDENTITY_UPDATE,
  CART_CREATE,
  CART_LINES_ADD,
  CART_LINES_REMOVE,
  CART_LINES_UPDATE,
  CART_QUERY,
} from "@/lib/shopify/queries";
import { EMPTY_CART, type Cart, type CartLine } from "@/lib/shopify/types";

/**
 * Cart Server Actions. The cart ID lives in an httpOnly cookie and every
 * Storefront call happens on the server with the private token.
 * Checkout always redirects to Shopify's hosted checkout (`checkoutUrl`).
 */

const CART_COOKIE = "sambapet_cart_v1";
const DEV_CART_COOKIE = "sambapet_dev_cart_v1";
const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 14,
};

type RawCart = Omit<Cart, "lines"> & { lines: { nodes: CartLine[] } };
type MutationResult = { cart: RawCart | null; userErrors: Array<{ message: string }> };

const normalize = (raw: RawCart | null): Cart =>
  raw ? { ...raw, lines: raw.lines.nodes } : EMPTY_CART;

async function buyerIp(): Promise<string | undefined> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;
}

function assertNoErrors(result: MutationResult) {
  if (result.userErrors.length) throw new Error(result.userErrors.map((e) => e.message).join("; "));
}

/* ---------------- Development cart (no Shopify credentials) ---------------- */
type DevLine = { m: string; q: number };

async function readDevLines(): Promise<DevLine[]> {
  const raw = (await cookies()).get(DEV_CART_COOKIE)?.value;
  try {
    return raw ? (JSON.parse(raw) as DevLine[]) : [];
  } catch {
    return [];
  }
}

async function writeDevLines(lines: DevLine[]): Promise<Cart> {
  (await cookies()).set(DEV_CART_COOKIE, JSON.stringify(lines), COOKIE_OPTS);
  return buildDevCart(lines);
}

async function buildDevCart(lines: DevLine[]): Promise<Cart> {
  await commerceDb.ensureHydrated();
  return commerceDb.read((db) => {
    const cartLines: CartLine[] = [];
    for (const { m, q } of lines) {
      const ep = db.products.find((p) => p.variants.some((v) => v.id === m));
      const rawVar = ep?.variants.find((v) => v.id === m);
      if (!ep || !rawVar || isRetiredOrBlockedPresentation(ep, rawVar)) continue;
      const product = mapEnterpriseProductToStorefrontProduct(db, ep);
      const v = product.variants.find((x) => x.id === m);
      if (!v) continue;
      cartLines.push({
        id: m,
        quantity: q,
        cost: {
          totalAmount: {
            amount: String(Number(v.price.amount) * q),
            currencyCode: v.price.currencyCode,
          },
        },
        merchandise: {
          id: v.id,
          sku: v.sku,
          unitsPerPack: v.unitsPerPack,
          title: v.title,
          selectedOptions: v.selectedOptions,
          image: v.image,
          price: v.price,
          product: { handle: product.handle, title: product.title },
        },
      });
    }
    const subtotal = cartLines.reduce((s, l) => s + Number(l.cost.totalAmount.amount), 0);
    const money = { amount: String(subtotal), currencyCode: "COP" };
    return {
      id: "sambapet-native-cart",
      checkoutUrl: cartLines.length > 0 ? "/checkout" : null,
      totalQuantity: cartLines.reduce((s, l) => s + l.quantity, 0),
      lines: cartLines,
      cost: { subtotalAmount: money, totalAmount: money },
    };
  });
}

/* ---------------- Public actions ---------------- */

export async function getCartAction(): Promise<Cart> {
  if (!isShopifyConfigured) return buildDevCart(await readDevLines());

  const id = (await cookies()).get(CART_COOKIE)?.value;
  if (!id) return EMPTY_CART;
  try {
    const data = await storefrontFetch<{ cart: RawCart | null }>(CART_QUERY, { id }, { buyerIp: await buyerIp() });
    return normalize(data.cart);
  } catch {
    return EMPTY_CART;
  }
}

export async function addToCartAction(merchandiseId: string, quantity = 1): Promise<Cart> {
  const qty = Math.max(1, Math.min(99, Math.floor(quantity)));

  if (!isShopifyConfigured) {
    await commerceDb.ensureHydrated();
    const currentLines = await readDevLines();
    const candidateLines = currentLines.map((l) => ({ ...l }));
    const existing = candidateLines.find((l) => l.m === merchandiseId);
    if (existing) {
      existing.q = Math.min(99, existing.q + qty);
    } else {
      candidateLines.push({ m: merchandiseId, q: qty });
    }

    const stockCheck = commerceDb.read((db) =>
      validateCartLinesSharedComponentStock(
        db,
        candidateLines.map((l) => ({ variantId: l.m, quantity: l.q })),
      ),
    );
    if (!stockCheck.valid) {
      throw new Error(
        stockCheck.error ??
          "No hay existencias físicas suficientes para combinar estas presentaciones en tu carrito.",
      );
    }

    return writeDevLines(candidateLines);
  }

  const store = await cookies();
  const cartId = store.get(CART_COOKIE)?.value;
  const lines = [{ merchandiseId, quantity: qty }];
  const ip = await buyerIp();

  if (cartId) {
    const data = await storefrontFetch<{ cartLinesAdd: MutationResult }>(CART_LINES_ADD, { cartId, lines }, { buyerIp: ip });
    if (data.cartLinesAdd.cart) {
      assertNoErrors(data.cartLinesAdd);
      return normalize(data.cartLinesAdd.cart);
    }
  }

  // No cart yet (or it expired): create one.
  const data = await storefrontFetch<{ cartCreate: MutationResult }>(CART_CREATE, { lines }, { buyerIp: ip });
  assertNoErrors(data.cartCreate);
  if (data.cartCreate.cart?.id) store.set(CART_COOKIE, data.cartCreate.cart.id, COOKIE_OPTS);
  return normalize(data.cartCreate.cart);
}

export async function updateLineAction(lineId: string, quantity: number): Promise<Cart> {
  if (quantity <= 0) return removeLineAction(lineId);
  const qty = Math.min(99, Math.floor(quantity));

  if (!isShopifyConfigured) {
    await commerceDb.ensureHydrated();
    const currentLines = await readDevLines();
    const candidateLines = currentLines.map((l) =>
      l.m === lineId ? { ...l, q: qty } : { ...l },
    );
    const stockCheck = commerceDb.read((db) =>
      validateCartLinesSharedComponentStock(
        db,
        candidateLines.map((l) => ({ variantId: l.m, quantity: l.q })),
      ),
    );
    if (!stockCheck.valid) {
      throw new Error(
        stockCheck.error ??
          `Solo quedan ${commerceDb.read((db) => getVariantAvailableStock(db, lineId))} unidades disponibles en inventario.`,
      );
    }
    return writeDevLines(candidateLines);
  }

  const cartId = (await cookies()).get(CART_COOKIE)?.value;
  if (!cartId) return EMPTY_CART;
  const data = await storefrontFetch<{ cartLinesUpdate: MutationResult }>(
    CART_LINES_UPDATE,
    { cartId, lines: [{ id: lineId, quantity: qty }] },
    { buyerIp: await buyerIp() },
  );
  assertNoErrors(data.cartLinesUpdate);
  return normalize(data.cartLinesUpdate.cart);
}

/** Shopify Markets: persist the chosen country and localise the cart/checkout. */
export async function setCountryAction(countryCode: string): Promise<void> {
  if (!/^[A-Z]{2}$/.test(countryCode)) return;
  const store = await cookies();
  store.set("sambapet_country", countryCode, { ...COOKIE_OPTS, httpOnly: false });
  const cartId = store.get(CART_COOKIE)?.value;
  if (!isShopifyConfigured || !cartId) return;
  await storefrontFetch(CART_BUYER_IDENTITY_UPDATE, { cartId, buyerIdentity: { countryCode } }, { buyerIp: await buyerIp() });
}

export async function removeLineAction(lineId: string): Promise<Cart> {
  if (!isShopifyConfigured) {
    return writeDevLines((await readDevLines()).filter((l) => l.m !== lineId));
  }

  const cartId = (await cookies()).get(CART_COOKIE)?.value;
  if (!cartId) return EMPTY_CART;
  const data = await storefrontFetch<{ cartLinesRemove: MutationResult }>(
    CART_LINES_REMOVE,
    { cartId, lineIds: [lineId] },
    { buyerIp: await buyerIp() },
  );
  assertNoErrors(data.cartLinesRemove);
  return normalize(data.cartLinesRemove.cart);
}

export async function clearCartAction(): Promise<Cart> {
  const store = await cookies();
  store.delete(DEV_CART_COOKIE);
  store.delete(CART_COOKIE);
  return EMPTY_CART;
}
