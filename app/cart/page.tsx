import type { Metadata } from "next";
import { CartPageClient } from "@/components/cart/CartPageClient";

export const metadata: Metadata = {
  title: "Carrito de Compras",
  description: "Revisa tu carrito de productos para perros en Samba Pet, verifica presentación, flete y total, y continúa al pago seguro en Colombia.",
  alternates: { canonical: "/cart" },
};

export default function CartPage() {
  return (
    <div className="bg-[#FFF8F0] pb-20 pt-[calc(var(--header-h)+2.5rem)] text-[#192B46] sm:pb-24 sm:pt-[calc(var(--header-h)+3.5rem)] md:pb-32">
      <div className="container-x">
        <div className="mb-8 border-b border-line pb-6 sm:mb-10 sm:pb-8">
          <p className="eyebrow text-[#B94417]">Tienda Oficial · Samba Pet</p>
          <h1 className="display-l mt-2.5 text-[#192B46] sm:mt-3">Tu Carrito</h1>
        </div>
        <CartPageClient />
      </div>
    </div>
  );
}
