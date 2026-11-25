import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "@/components/ui/Icons";
import { site } from "@/lib/utils/site";

export const metadata: Metadata = {
  title: "Mi Cuenta",
  description: "Accede a tu cuenta de cliente e historial de pedidos de VIDECOL en Colombia.",
  alternates: { canonical: "/account" },
};

export default function AccountPage() {
  const hasShopifyAccountUrl = Boolean(
    site.accountUrl && !site.accountUrl.includes("00000000"),
  );

  return (
    <div className="bg-bone pb-20 pt-[calc(var(--header-h)+3rem)] text-ink sm:pb-24 sm:pt-[calc(var(--header-h)+4rem)] md:pb-32">
      <div className="container-x">
        <div className="mx-auto max-w-2xl rounded-2xl border border-line bg-bone-2 p-6 sm:rounded-3xl sm:p-12">
          <p className="eyebrow text-sage-deep">Portal de Clientes y Pedidos VIDECOL</p>
          <h1 className="display-m mt-3 text-ink">Tu Cuenta, Pedidos y Garantías</h1>
          <p className="mt-4 text-sm leading-relaxed text-mute sm:text-base">
            Consulta en tiempo real el estado logístico de tus compras y el seguimiento de tu guía de transporte en VIDECOL Colombia.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap">
            <Link href="/rastrear" className="btn btn-primary arrow-link w-full sm:w-auto">
              Rastrear mi pedido <ArrowRight />
            </Link>
            <Link href="/products/quavite-chrome-pro" className="btn btn-ghost w-full sm:w-auto">
              Ver filtro Geyser Euro
            </Link>
            {hasShopifyAccountUrl && (
              <a
                href={site.accountUrl}
                className="btn btn-ghost w-full sm:w-auto"
                rel="noopener noreferrer"
              >
                Portal Externo
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
