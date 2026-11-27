import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "@/components/ui/Icons";
import { site } from "@/lib/utils/site";

export default function NotFound() {
  return (
    <div className="bg-bone pb-24 pt-[calc(var(--header-h)+3.5rem)] text-ink">
      <div className="container-x">
        <div className="mx-auto max-w-2xl rounded-3xl border border-line bg-white p-8 text-center shadow-sm sm:p-14">
          <div className="mx-auto grid size-20 place-items-center overflow-hidden rounded-full border border-line bg-bone p-1.5 shadow-2xs">
            <Image
              src={site.logo}
              alt="Logo oficial Samba Pet"
              width={72}
              height={72}
              className="h-full w-full object-contain"
            />
          </div>

          <p className="eyebrow mt-5 text-[#B94417]">Error 404 · Página no encontrada en Samba Pet</p>
          <h1 className="display-m mt-2.5 text-[#192B46]">
            Esta ruta no existe o cambió de ubicación.
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#273447] sm:text-base">
            No encontramos la página que buscabas, pero nuestro catálogo de snacks horneados, alimento seco y accesorios para perros está disponible con despacho a toda Colombia.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:flex-wrap">
            <Link href="/products" className="btn btn-primary arrow-link w-full sm:w-auto">
              Ver productos para perros <ArrowRight />
            </Link>
            <Link href="/distribuidores" className="btn btn-secondary w-full sm:w-auto">
              Cotizar por volumen
            </Link>
            <Link href="/rastrear" className="btn btn-ghost w-full sm:w-auto">
              Rastrear mi pedido
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
