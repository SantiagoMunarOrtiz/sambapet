import type { Metadata } from "next";
import Link from "next/link";
import { ReviewsSection } from "@/components/sections/ReviewsSection";
import { site } from "@/lib/utils/site";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Opiniones Verificadas de Compradores",
  description: `Conoce las opiniones verificadas de tutores de perros en Colombia sobre las galletas de hígado, alimento seco y accesorios de ${site.name}.`,
  alternates: { canonical: "/resenas" },
};

export default function ResenasPage() {
  return (
    <div className="bg-[#FFF8F0] pb-20 pt-[calc(var(--header-h)+2rem)] text-[#192B46] sm:pb-24 sm:pt-[calc(var(--header-h)+2.75rem)]">
      <div className="container-x">
        <nav aria-label="Ruta de navegación" className="text-xs text-[#273447]">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/" className="hover:text-[#192B46]">
                Inicio
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="font-semibold text-[#192B46]">
              Opiniones Verificadas · Samba Pet
            </li>
          </ol>
        </nav>
      </div>

      <ReviewsSection standalonePage />
    </div>
  );
}
