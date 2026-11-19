import crypto from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { TAGS } from "@/lib/shopify";

/**
 * Shopify Webhook revalidation endpoint.
 * Uses constant-time secret verification (`crypto.timingSafeEqual`).
 */
export async function POST(req: NextRequest) {
  const secret = process.env.SHOPIFY_REVALIDATION_SECRET?.trim();
  const provided = (
    req.nextUrl.searchParams.get("secret") ??
    req.headers.get("x-shopify-revalidation-secret") ??
    ""
  ).trim();

  const isMatch =
    Boolean(secret) &&
    Boolean(provided) &&
    secret!.length === provided.length &&
    crypto.timingSafeEqual(Buffer.from(secret!, "utf8"), Buffer.from(provided, "utf8"));

  if (!isMatch) {
    return NextResponse.json({ ok: false, error: "Invalid secret" }, { status: 401 });
  }

  revalidateTag(TAGS.products, "max");
  revalidateTag(TAGS.collections, "max");

  return NextResponse.json({
    ok: true,
    revalidated: [TAGS.products, TAGS.collections],
    now: Date.now(),
  });
}
