import type { Metadata } from "next";
import Link from "next/link";
import { B2BSection } from "@/components/sections/B2BSection";
import { site } from "@/lib/utils/site";

export const metadata: Metadata = {
  title: "Ser Distribuidores",
  description: `Conviértete en distribuidor autorizado de ${site.name} en Colombia: Productos ecológicos 100% compostables (bolsas, vasos, contenedores, cubiertos) y Filtros de agua Geyser Aragon.`,
  alternates: { canonical: "/distribuidores" },
};

export default function DistribuidoresPage() {
  return (
    <div className="bg-[#062E22] pt-[var(--header-h)] text-bone">
      <div className="container-x pt-6">
        <nav aria-label="Ruta de navegación" className="text-xs text-bone/70">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/" className="hover:text-white">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="font-medium text-emerald-300">
              Ser Distribuidores
            </li>
          </ol>
        </nav>
      </div>

      <B2BSection standalonePage />
    </div>
  );
}
