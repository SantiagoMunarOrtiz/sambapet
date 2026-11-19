import "server-only";
import { createStorefrontClient } from "@shopify/hydrogen-react";

/**
 * Server-only Storefront API client built on Hydrogen React.
 * The private token is read from server env and never bundled for the browser
 * (`server-only` makes any client import a build error).
 */

const storeDomain = process.env.SHOPIFY_STORE_DOMAIN;
const privateToken = process.env.SHOPIFY_STOREFRONT_PRIVATE_TOKEN;

export const isShopifyConfigured = Boolean(
  storeDomain &&
    privateToken &&
    !storeDomain.startsWith("your-store") &&
    !privateToken.includes("xxxx"),
);

const client = isShopifyConfigured
  ? createStorefrontClient({
      storeDomain: `https://${storeDomain}`,
      privateStorefrontToken: privateToken,
      storefrontApiVersion: process.env.SHOPIFY_STOREFRONT_API_VERSION ?? "2026-04",
    })
  : null;

type GraphQLResponse<T> = { data?: T; errors?: Array<{ message: string }> };

export class ShopifyError extends Error {}

export async function storefrontFetch<T>(
  query: string,
  variables: Record<string, unknown> = {},
  options: { buyerIp?: string } = {},
): Promise<T> {
  if (!client) throw new ShopifyError("Shopify is not configured.");

  const res = await fetch(client.getStorefrontApiUrl(), {
    method: "POST",
    headers: client.getPrivateTokenHeaders({ buyerIp: options.buyerIp }),
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    throw new ShopifyError(`Storefront API ${res.status}: ${res.statusText}`);
  }

  const json = (await res.json()) as GraphQLResponse<T>;
  if (json.errors?.length) {
    throw new ShopifyError(json.errors.map((e) => e.message).join("; "));
  }
  if (!json.data) throw new ShopifyError("Storefront API returned no data.");
  return json.data;
}
