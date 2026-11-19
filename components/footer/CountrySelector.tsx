import "server-only";
import { isShopifyConfigured, storefrontFetch } from "@/lib/shopify/client";
import { LOCALIZATION_QUERY } from "@/lib/shopify/queries";
import { CountrySelectClient } from "./CountrySelectClient";

type Localization = {
  localization: {
    availableCountries: Array<{ isoCode: string; name: string; currency: { isoCode: string } }>;
    country: { isoCode: string };
  };
};

async function getLocalization() {
  if (!isShopifyConfigured) return null;
  try {
    return (await storefrontFetch<Localization>(LOCALIZATION_QUERY)).localization;
  } catch {
    return null;
  }
}

/** Renders only when Shopify Markets exposes more than one country. */
export async function CountrySelector() {
  const loc = await getLocalization();
  if (!loc || loc.availableCountries.length < 2) return null;
  return (
    <CountrySelectClient
      defaultCountry={loc.country.isoCode}
      countries={loc.availableCountries.map((c) => ({
        code: c.isoCode,
        label: `${c.name} (${c.currency.isoCode})`,
      }))}
    />
  );
}
