"use client";

import { useTransition } from "react";
import { setCountryAction } from "@/app/actions/cart";

export function CountrySelectClient({
  countries,
  defaultCountry,
}: {
  countries: Array<{ code: string; label: string }>;
  defaultCountry: string;
}) {
  const [pending, start] = useTransition();
  return (
    <label className="flex items-center gap-2">
      <span className="sr-only">Country / region</span>
      <select
        id="country-select"
        defaultValue={defaultCountry}
        disabled={pending}
        onChange={(e) => start(() => setCountryAction(e.target.value))}
        className="rounded-full border border-line-dark bg-transparent px-3 py-1.5 text-bone/80"
      >
        {countries.map((c) => (
          <option key={c.code} value={c.code} className="text-ink">
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}
