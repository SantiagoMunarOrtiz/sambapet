import type { Metadata } from "next";
import Link from "next/link";
import { B2BSection } from "@/components/sections/B2BSection";
import { site } from "@/lib/utils/site";

export const metadata: Metadata = {
  title: "Cotizar por Volumen · Canal Mayorista y Distribuidores",
  description: `Cotiza por volumen y conviértete en distribuidor autorizado de ${site.name} en Colombia: cajas mayoristas de galletas de hígado horneadas, alimento seco balanceado y accesorios para perros.`,
  alternates: { canonical: "/distribuidores" },
};

export default function DistribuidoresPage() {
  return (
    <div className="bg-[#192B46] pt-[var(--header-h)] text-[#FFF8F0]">
      <div className="container-x pt-6">
        <nav aria-label="Ruta de navegación" className="text-xs text-[#FFF8F0]/75">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/" className="hover:text-white">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="font-semibold text-[#E2A856]">
              Cotizar por volumen
            </li>
          </ol>
        </nav>
      </div>

      <B2BSection standalonePage />
    </div>
  );
}
