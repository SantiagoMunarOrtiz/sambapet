import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

const POLICIES: Record<
  string,
  { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }
> = {
  privacy: {
    title: "Política de Privacidad",
    subtitle: "Cómo Quavite protege los datos de clientes, analíticas y solicitudes corporativas B2B.",
    sections: [
      {
        heading: "1. Información que Recopilamos",
        body: "Cuando exploras nuestro catálogo de purificadores, agregas productos al carrito o envías una solicitud comercial B2B, recopilamos únicamente los datos necesarios para atender tu pedido — como la cookie de sesión del carrito, los datos de contacto suministrados en el formulario B2B y la información de pago procesada directamente por Shopify.",
      },
      {
        heading: "2. Cookies y Analíticas de Shopify",
        body: "Las cookies esenciales mantienen activo tu carrito entre páginas. Los eventos de analítica solo se envían a Shopify cuando otorgas tu consentimiento expreso.",
      },
      {
        heading: "3. Protección de Datos",
        body: "Quavite no vende información personal. Todas las transacciones comerciales y cuentas de usuario se procesan en la infraestructura segura de Shopify.",
      },
    ],
  },
  terms: {
    title: "Términos del Servicio",
    subtitle: "Condiciones aplicables a compras de purificadores al detal y solicitudes corporativas en Quavite.",
    sections: [
      {
        heading: "1. Productos y Especificaciones",
        body: "Todas las descripciones de sistemas de filtración, cartuchos de recambio Aragon y precios se administran a través de Shopify. Nos reservamos el derecho de actualizar la disponibilidad según inventario.",
      },
      {
        heading: "2. Pago y Checkout",
        body: "Todos los pedidos de tienda se completan a través del checkout cifrado y alojado por Shopify.",
      },
      {
        heading: "3. Proyectos Corporativos y B2B",
        body: "Las órdenes de dotación empresarial, HORECA o distribución mayorista se rigen por acuerdos comerciales directos con nuestro equipo de ingeniería comercial.",
      },
    ],
  },
  shipping: {
    title: "Política de Envíos · VIDECOL",
    subtitle: "Envío GRATIS ($0 COP) en todo pedido que no sea Contra Entrega a nivel nacional en Colombia.",
    sections: [
      {
        heading: "1. Todo Envío que No Sea Contra Entrega es GRATIS ($0 COP)",
        body: "Todos los pedidos pagados mediante Wompi (PSE, Nequi, Botón Bancolombia, Tarjetas Débito o Crédito), Mercado Pago o Transferencia Bancaria tienen Envío 100% GRATIS ($0 COP) a cualquier municipio o ciudad de Colombia, sin monto mínimo de compra.",
      },
      {
        heading: "2. Envíos con Pago Contra Entrega (Coordinadora)",
        body: "Si eliges la modalidad de Pago Contra Entrega, el sistema calcula y muestra de manera transparente la tarifa de envío y recaudo de la transportadora (Coordinadora Mercantil) antes de confirmar tu pedido. También puedes elegir la opción 'Paga el envío ahora y los productos al recibir' para despacho prioritario.",
      },
      {
        heading: "3. Despachos Mayoristas para Distribuidores",
        body: "Los envíos por volumen para nuestra red de distribuidores autorizados VIDECOL se despachan desde nuestras bodegas principales en Bogotá y Medellín con seguimiento en tiempo real en /rastrear.",
      },
    ],
  },
  returns: {
    title: "Política de Devoluciones y Garantía",
    subtitle: "Garantía de calidad hidráulica y atención de novedades en tu pedido Quavite.",
    sections: [
      {
        heading: "1. Compromiso de Calidad y Garantía",
        body: "Cada sistema Quavite y sus sellos hidrostáticos son verificados antes del despacho. Si algún componente presenta defectos de fábrica o daños durante el transporte, contáctanos con tu número de pedido para gestionar el cambio o garantía.",
      },
      {
        heading: "2. Lineamientos de Higiene Hidráulica",
        body: "Por razones de higiene y seguridad sanitaria del agua, los cartuchos purificadores Aragon cuyo sello termoencogible haya sido abierto o usado no pueden reingresar a inventario. Nuestro equipo técnico está disponible para asesorarte en la instalación con los adaptadores incluidos.",
      },
    ],
  },
};

type Props = {
  params: Promise<{ handle: string }>;
};

export function generateStaticParams() {
  return Object.keys(POLICIES).map((handle) => ({ handle }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const policy = POLICIES[handle];
  if (!policy) return { title: "Política No Encontrada" };
  return {
    title: policy.title,
    description: policy.subtitle,
    alternates: { canonical: `/policies/${handle}` },
  };
}

async function PolicyContent({ params }: Props) {
  const { handle } = await params;
  const policy = POLICIES[handle];
  if (!policy) notFound();

  return (
    <div className="container-x">
      <div className="mx-auto max-w-3xl">
        <p className="eyebrow text-sage-deep">Legal y Garantía Quavite</p>
        <h1 className="display-l mt-2.5 text-ink sm:mt-3">{policy.title}</h1>
        <p className="lede mt-3 text-mute sm:mt-4">{policy.subtitle}</p>

        <div className="mt-10 space-y-7 border-t border-line pt-8 sm:mt-12 sm:space-y-8 sm:pt-10">
          {policy.sections.map((s) => (
            <section key={s.heading} className="space-y-2">
              <h2 className="display-s text-ink">{s.heading}</h2>
              <p className="text-sm leading-relaxed text-mute sm:text-base">{s.body}</p>
            </section>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-2.5 border-t border-line pt-7 text-xs sm:mt-12 sm:gap-3 sm:pt-8">
          {Object.entries(POLICIES).map(([key, item]) => (
            <Link
              key={key}
              href={`/policies/${key}`}
              aria-current={key === handle ? "page" : undefined}
              className={
                key === handle
                  ? "rounded-full bg-ink px-4 py-2 font-medium text-bone"
                  : "rounded-full border border-line bg-bone-2 px-4 py-2 font-medium text-ink hover:border-ink"
              }
            >
              {item.title}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function PolicyPage(props: Props) {
  return (
    <div className="bg-bone pb-20 pt-[calc(var(--header-h)+2.5rem)] text-ink sm:pb-24 sm:pt-[calc(var(--header-h)+3.5rem)] md:pb-32">
      <Suspense fallback={<div className="container-x py-16 text-sm text-mute">Cargando política…</div>}>
        <PolicyContent {...props} />
      </Suspense>
    </div>
  );
}
