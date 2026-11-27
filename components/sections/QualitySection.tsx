"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight, VerifiedBadgeIcon } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";

const QUALITY_PILLARS = [
  {
    code: "S—01",
    title: "Guía clara de medición canina en centímetros (cm) y kilogramos (kg)",
    description:
      "Cada artículo indica qué medir en tu perro: contorno de pecho detrás de las patas delanteras (cm), contorno de cuello (cm), largo de lomo / altura a la cruz (cm) y peso corporal (kg).",
  },
  {
    code: "S—02",
    title: "Equivalencia real entre unidad individual y caja mayorista",
    description:
      "Si compras 1 bolsa individual se descuenta 1 unidad; si compras 1 Caja Mayorista (x10, x12 o x20 unidades) el sistema descuenta automáticamente su equivalencia exacta del mismo inventario físico.",
  },
  {
    code: "S—03",
    title: "Empaque Doypack con cierre zipper y ventana de inspección",
    description:
      "Puedes ver la forma, color e integridad de las galletas de hígado y croquetas antes de abrir la bolsa, y conservar su frescura tras cada uso gracias al cierre hermético.",
  },
  {
    code: "S—04",
    title: "Garantía oficial SAMBA PET S.A.S. y atención directa posventa",
    description:
      "Garantía de sellado hermético, inocuidad de lote y reposición o reembolso directo con nuestro equipo en Colombia.",
  },
];

/**
 * Sección 05 — Calculadora Interactiva de Talla y Porción Diaria para Perros + Estándares Samba Pet.
 */
export function QualitySection() {
  const sectionRef = useRef<HTMLElement>(null);

  // Calculadora interactiva en kg y cm para que el comprador dimensione talla, ración y presentación
  const [dogWeightKg, setDogWeightKg] = useState<number>(14);
  const [dogChestCm, setDogChestCm] = useState<number>(54);
  const [dogNeckCm, setDogNeckCm] = useState<number>(34);

  const safeWeight = Math.max(1, Math.min(65, dogWeightKg || 14));
  const safeChest = Math.max(22, Math.min(105, dogChestCm || 54));
  const safeNeck = Math.max(16, Math.min(70, dogNeckCm || 34));

  const dogSizeCategory =
    safeWeight <= 10 && safeChest <= 48
      ? "Talla Pequeña (Raza Pequeña)"
      : safeWeight <= 25 && safeChest <= 68
        ? "Talla Mediana (Raza Mediana)"
        : "Talla Grande / Gigante";

  const recommendedPouchSize =
    safeChest <= 58 && safeNeck <= 36 && safeWeight <= 18
      ? "Talla S/M · Paseo Diario (14 × 20 cm · Capacidad 250 g · SKU: ACC-001-SM)"
      : "Talla L/XL · Entrenamiento Canino (18 × 26 cm · Capacidad 500 g · SKU: ACC-001-LXL)";

  const dailyDryFoodGrams = Math.round(safeWeight * (safeWeight <= 10 ? 22 : safeWeight <= 25 ? 16 : 13));
  const daysPer1KgBag = Math.max(1, Math.round(1000 / Math.max(40, dailyDryFoodGrams)));
  const dailyLiverBiscuits =
    safeWeight <= 10 ? "2 a 4 galletas/día" : safeWeight <= 25 ? "5 a 8 galletas/día" : "9 a 14 galletas/día";

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const q = gsap.utils.selector(sectionRef);

      gsap.fromTo(
        q("[data-qual-reveal]"),
        { opacity: 0, y: 22 },
        {
          opacity: 1,
          y: 0,
          duration: 0.8,
          stagger: 0.08,
          ease: EASE.out,
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top 80%",
            once: true,
          },
        },
      );
    },
    { scope: sectionRef },
  );

  return (
    <section
      ref={sectionRef}
      id="guia-tallas-perros"
      aria-labelledby="quality-heading"
      className="relative overflow-hidden border-t border-line bg-[#F5EBDD] py-16 text-[#192B46] sm:py-24 md:py-32"
    >
      <div className="container-x">
        <div className="grid items-start gap-10 sm:gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="space-y-6 lg:col-span-6">
            <p data-qual-reveal className="eyebrow text-[#B94417]">
              04 · Guía de Medición Canina y Calidad Industrial
            </p>
            <h2 id="quality-heading" data-qual-reveal className="display-l text-[#192B46]">
              ¿Qué Medir En Tu Perro Antes De Elegir?
            </h2>
            <p data-qual-reveal className="lede text-[#273447]">
              Para acertar con la talla del pouch dispensador, el calibre de croqueta y la ración diaria de galletas de hígado, mide a tu perro con cinta métrica en <strong>centímetros (cm)</strong> y verifica su peso en <strong>kilogramos (kg)</strong>.
            </p>

            <div
              data-qual-reveal
              className="overflow-hidden rounded-3xl border border-line bg-white shadow-sm"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#192B46]">
                <Image
                  src="/images/hero.webp"
                  alt="Perro Golden Retriever junto a bolsa de Galletas de Hígado Samba Pet mostrando proporción real del empaque"
                  fill
                  sizes="(min-width: 1024px) 48vw, 100vw"
                  className="object-cover"
                />
              </div>
              <div className="p-5 sm:p-6">
                <div className="flex items-center gap-2 text-xs font-bold text-[#B94417]">
                  <VerifiedBadgeIcon size={16} />
                  <span>CÓMO MEDIR EN 3 PASOS (UNIDADES: CM Y KG)</span>
                </div>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#273447] sm:text-sm">
                  <li>
                    <strong>1. Contorno de pecho (cm):</strong> Rodea la caja torácica del perro con cinta métrica justo detrás de las patas delanteras en su parte más ancha.
                  </li>
                  <li>
                    <strong>2. Contorno de cuello (cm) y altura a la cruz (cm):</strong> Mide la base del cuello donde reposa el collar y la altura desde el suelo hasta el lomo.
                  </li>
                  <li>
                    <strong>3. Peso corporal (kg):</strong> Pesa a tu perro en kilogramos para calcular los gramos exactos de alimento seco y galletas por día.
                  </li>
                </ul>
              </div>
            </div>

            <div className="space-y-3">
              {QUALITY_PILLARS.map((pillar) => (
                <div
                  key={pillar.code}
                  data-qual-reveal
                  className="rounded-2xl border border-line bg-white p-4 sm:p-5"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-bold text-[#B94417]">
                      {pillar.code}
                    </span>
                    <h3 className="text-sm font-bold text-[#192B46] sm:text-base">
                      {pillar.title}
                    </h3>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#273447] sm:text-sm">
                    {pillar.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Calculadora Interactiva de Talla y Ración Diaria para Perros */}
          <div data-qual-reveal className="lg:col-span-6">
            <div className="rounded-3xl border border-[#192B46]/15 bg-white p-6 shadow-md sm:p-8">
              <span className="inline-block rounded-full bg-[#FFF8F0] px-3 py-1 font-mono text-xs font-bold text-[#B94417]">
                CALCULADORA CANINA SAMBA PET (KG / CM)
              </span>
              <h3 className="display-m mt-3 text-[#192B46]">
                Calcula la talla y porción diaria de tu perro
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#273447] sm:text-sm">
                Ajusta las 3 medidas de tu perro para ver qué talla y presentación de Samba Pet le corresponde:
              </p>

              <div className="mt-6 space-y-5">
                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-[#192B46] sm:text-sm">
                    <label htmlFor="calc-dog-weight">1. Peso corporal del perro (kg)</label>
                    <span className="rounded-lg bg-[#192B46] px-2.5 py-1 font-mono text-white">
                      {safeWeight} kg
                    </span>
                  </div>
                  <input
                    id="calc-dog-weight"
                    type="range"
                    min={2}
                    max={55}
                    value={safeWeight}
                    onChange={(e) => setDogWeightKg(Number(e.target.value))}
                    className="mt-2 w-full accent-[#B94417]"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-[#273447]">
                    <span>2 kg (Mini)</span>
                    <span>15 kg (Mediano)</span>
                    <span>35+ kg (Grande)</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-[#192B46] sm:text-sm">
                    <label htmlFor="calc-dog-chest">2. Contorno de pecho / tórax (cm)</label>
                    <span className="rounded-lg bg-[#192B46] px-2.5 py-1 font-mono text-white">
                      {safeChest} cm
                    </span>
                  </div>
                  <input
                    id="calc-dog-chest"
                    type="range"
                    min={25}
                    max={95}
                    value={safeChest}
                    onChange={(e) => setDogChestCm(Number(e.target.value))}
                    className="mt-2 w-full accent-[#B94417]"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-[#273447]">
                    <span>25 cm</span>
                    <span>58 cm (Corte S/M → L/XL)</span>
                    <span>95 cm</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-[#192B46] sm:text-sm">
                    <label htmlFor="calc-dog-neck">3. Contorno de cuello (cm)</label>
                    <span className="rounded-lg bg-[#192B46] px-2.5 py-1 font-mono text-white">
                      {safeNeck} cm
                    </span>
                  </div>
                  <input
                    id="calc-dog-neck"
                    type="range"
                    min={18}
                    max={65}
                    value={safeNeck}
                    onChange={(e) => setDogNeckCm(Number(e.target.value))}
                    className="mt-2 w-full accent-[#B94417]"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-[#273447]">
                    <span>18 cm</span>
                    <span>36 cm</span>
                    <span>65 cm</span>
                  </div>
                </div>
              </div>

              {/* Resultado calculado */}
              <div className="mt-7 rounded-2xl border border-[#192B46]/15 bg-[#FFF8F0] p-5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#B94417]">
                  Recomendación Oficial Samba Pet para tu perro ({safeWeight} kg · Pecho {safeChest} cm):
                </div>

                <dl className="mt-3.5 space-y-3 text-xs sm:text-sm">
                  <div className="flex flex-col justify-between gap-1 border-b border-line pb-2.5 sm:flex-row">
                    <dt className="text-[#273447]">Clasificación morfológica:</dt>
                    <dd className="font-bold text-[#192B46]">{dogSizeCategory}</dd>
                  </div>
                  <div className="flex flex-col justify-between gap-1 border-b border-line pb-2.5 sm:flex-row">
                    <dt className="text-[#273447]">Galletas de Hígado (SNK-001):</dt>
                    <dd className="font-bold text-[#B94417]">{dailyLiverBiscuits}</dd>
                  </div>
                  <div className="flex flex-col justify-between gap-1 border-b border-line pb-2.5 sm:flex-row">
                    <dt className="text-[#273447]">Alimento Seco Horneado (ALI-001):</dt>
                    <dd className="font-bold text-[#192B46]">
                      {dailyDryFoodGrams} g/día (1 bolsa de 1 kg rinde ~{daysPer1KgBag} días)
                    </dd>
                  </div>
                  <div className="flex flex-col justify-between gap-1 pt-0.5">
                    <dt className="text-[#273447]">Talla de Pouch Dispensador (ACC-001):</dt>
                    <dd className="font-bold text-[#192B46]">{recommendedPouchSize}</dd>
                  </div>
                </dl>
              </div>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Link href="/products" className="btn btn-primary arrow-link flex-1">
                  Ver productos para perros <ArrowRight />
                </Link>
                <Link href="/distribuidores" className="btn btn-secondary flex-1">
                  Cotizar por volumen
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
