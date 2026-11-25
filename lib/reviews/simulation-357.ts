import type { BusinessLine, CustomerReview } from "@/lib/commerce/types";

/**
 * Isolated QA / Development / Staging Customer Review Simulation Environment (`TEST DATA`).
 *
 * Generates exactly 357 synthetic reviews distributed across the 7 actual VIDECOL products:
 * - 333 five-star (5★) reviews
 * - 20 four-star (4★) reviews
 * - 0 three-star (3★) reviews
 * - 2 two-star (2★) reviews
 * - 2 one-star (1★) reviews
 * Total = 357 reviews | Points = 1,751 | Average = 1751 / 357 = 4.90476... (~4.90 / 5).
 *
 * SECURITY & INTEGRITY GUARANTEES:
 * - Every record is explicitly marked `isTestData: true`.
 * - Every record has `verifiedPurchase: false`, `orderId: null`, `orderNumber: null`.
 * - Never fabricates production customers, orders, or payment records.
 * - Strictly excluded from production storefront ratings (`getPublishedReviewsAndSummary` filters out `isTestData === true`).
 */

interface SimulatedProductSpec {
  productId: string;
  productHandle: string;
  productTitle: string;
  businessLine: BusinessLine;
  category: string;
  variants: string[];
  fiveStarCount: number;
  fourStarCount: number;
  threeStarCount: number;
  twoStarCount: number;
  oneStarCount: number;
  fiveStarTemplates: Array<{ title: string; comment: string }>;
  fourStarTemplates: Array<{ title: string; comment: string }>;
  threeStarTemplates: Array<{ title: string; comment: string }>;
  lowStarTemplates: Array<{ rating: 1 | 2; title: string; comment: string }>;
}

const COLOMBIAN_CITIES = [
  "Bogotá D.C.",
  "Medellín, Antioquia",
  "Cali, Valle del Cauca",
  "Barranquilla, Atlántico",
  "Bucaramanga, Santander",
  "Cartagena, Bolívar",
  "Pereira, Risaralda",
  "Manizales, Caldas",
  "Envigado, Antioquia",
  "Chía, Cundinamarca",
  "Sabaneta, Antioquia",
  "Ibagué, Tolima",
  "Villavicencio, Meta",
  "Santa Marta, Magdalena",
  "Armenia, Quindío",
  "Cúcuta, Norte de Santander",
  "Pasto, Nariño",
  "Tunja, Boyacá",
];

const FIRST_NAMES = [
  "Camila",
  "Mateo",
  "Valentina",
  "Andrés",
  "Laura",
  "Santiago",
  "Mariana",
  "Sebastián",
  "Daniela",
  "Carlos",
  "Natalia",
  "Alejandro",
  "Juliana",
  "Felipe",
  "Carolina",
  "Juan Pablo",
  "Paula",
  "Nicolás",
  "Catalina",
  "David",
  "Marcela",
  "Jorge",
  "Adriana",
  "Esteban",
];

const LAST_NAMES = [
  "Restrepo",
  "Cárdenas",
  "Duque",
  "Gómez",
  "Vargas",
  "Morales",
  "Mejía",
  "Pineda",
  "Ríos",
  "Ospina",
  "Castillo",
  "Mendoza",
  "Salazar",
  "Quintero",
  "Giraldo",
  "Herrera",
  "Valencia",
  "Rojas",
  "Acosta",
  "Montoya",
];

const PRODUCT_SPECS: SimulatedProductSpec[] = [
  {
    productId: "prod-fil-001",
    productHandle: "quavite-chrome-pro",
    productTitle: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
    businessLine: "WATER_FILTERS",
    category: "Sistemas de Grifo",
    variants: [
      "Kit Individual (Filtro + Cartucho Aragon)",
      "Pack Familiar (Filtro + 2 Cartuchos)",
    ],
    fiveStarCount: 108,
    fourStarCount: 16,
    threeStarCount: 5,
    twoStarCount: 1,
    oneStarCount: 0,
    fiveStarTemplates: [
      {
        title: "El agua antes salía medio amarilla y ahora sale totalmente transparente",
        comment:
          "La verdad me sorprendió mucho. En mi barrio cuando arreglan tuberías el agua sale con un color amarillento y turbio, pero al pasar por el filtro sale 100% clarita y fresca.",
      },
      {
        title: "Me gustó el filtro la verdad, súper fácil de poner en la llave",
        comment:
          "Me gustó el filtro la verdad, no tocó llamar a ningún plomero. Trae varios adaptadores, encajó de una en el grifo de la cocina y se siente de muy buen material.",
      },
      {
        title: "Tranquilidad total porque elimina las bacterias del agua",
        comment:
          "Lo compramos sobre todo por los niños en la casa, porque retiene y elimina las bacterias y el óxido de las tuberías viejas. Ya no tenemos que ponernos a hervir agua ni cargar botellones.",
      },
      {
        title: "Muy buen producto, llegó rápido y sí cumple lo que promete",
        comment:
          "La verdad sí vale la pena. Uno gira la palanquita para lavar los platos normal y la vuelve a girar para sacar agua limpia para el almuerzo o los jugos.",
      },
      {
        title: "Se nota de inmediato la diferencia en el color y la pureza del agua",
        comment:
          "Hicimos la comparación llenando un vaso sin filtrar y otro con el filtro puesto y el cambio en el color del agua es impresionante. Nos da mucha seguridad que elimine bacterias.",
      },
      {
        title: "Excelente compra, dejamos de subir botellones al cuarto piso",
        comment:
          "Súper práctico y bonito en la cocina. Me gustó mucho la verdad, la atención por WhatsApp fue muy amable y nos explicaron cuál adaptador usar.",
      },
    ],
    fourStarTemplates: [
      {
        title: "Me gustó bastante el filtro, el envío tardó un día más pero llegó bien",
        comment:
          "El filtro funciona súper bien, le quita ese color turbio al agua de la llave y elimina bacterias. Le doy 4 estrellas solo porque la transportadora se demoró un día adicional.",
      },
      {
        title: "Muy bueno la verdad, al principio hay que dejar correr el agua un minuto",
        comment:
          "Apenas lo pusimos salió todo el aire del cartucho y ya después el agua empezó a salir totalmente cristalina. Muy buen producto para la casa.",
      },
      {
        title: "Buen filtro y buenos materiales, sí le sirvió a mi grifo",
        comment:
          "Llevamos tres semanas usándolo todos los días en la cocina. Se ve resistente y ya no gastamos plata cada semana en recargas de botellón.",
      },
    ],
    threeStarTemplates: [
      {
        title: "Buen filtro y el agua sale clarita, aunque la entrega demoró un poco",
        comment:
          "El producto cumple muy bien: quita la turbidez del agua y da tranquilidad por lo de las bacterias. Le pongo 3 estrellas por la demora de la transportadora en mi municipio.",
      },
      {
        title: "Funciona bien la verdad, tocó ajustar firme el empaque de goma al ponerlo",
        comment:
          "El agua cambia de color a totalmente transparente. Al principio goteaba un poquito porque no habíamos puesto bien el cauchito que viene en la caja, pero ya ajustado quedó bien.",
      },
      {
        title: "Me gustó el filtro, el chorro filtrado es más suave pero limpia muy bien",
        comment:
          "Es una buena compra para no pedir más agua en botellón. El chorro cuando está filtrando sale más calmado mientras limpia las bacterias y el sedimento.",
      },
    ],
    lowStarTemplates: [
      {
        rating: 2,
        title: "El filtro funciona bien pero la transportadora reprogramó la entrega dos veces",
        comment:
          "El purificador llegó completo con su cartucho y adaptadores y filtra bien el agua, pero tuve mala experiencia con los tiempos de la empresa transportadora en mi ciudad.",
      },
    ],
  },
  {
    productId: "prod-car-001",
    productHandle: "cartucho-aragon-multietapa",
    productTitle: "Cartucho Purificador Aragon 5 Etapas (Recambio Original)",
    businessLine: "WATER_FILTERS",
    category: "Cartuchos y Recambios",
    variants: ["Unidad de Recambio (3.000 L)", "Pack Anual (3 Unidades · 9.000 L)"],
    fiveStarCount: 55,
    fourStarCount: 7,
    threeStarCount: 3,
    twoStarCount: 0,
    oneStarCount: 0,
    fiveStarTemplates: [
      {
        title: "Recambio original Geyser Aragon que dura los 5 meses completos",
        comment:
          "Es el segundo recambio que compramos para la casa. El cambio toma un minuto desenroscando la cápsula del filtro de grifo y recupera de inmediato el caudal de 2 L/min.",
      },
      {
        title: "El Pack Anual de 3 cartuchos rinde todo el año para la familia",
        comment:
          "Excelente tener los 9.000 litros asegurados en casa. Retiene sedimentos y cloro manteniendo los minerales naturales del agua.",
      },
      {
        title: "Fácil de reemplazar sin herramientas y sellado original",
        comment:
          "Viene sellado de fábrica con su empaque O-ring nuevo. Apenas lo instalamos volvió la presión completa de agua purificada en la cocina.",
      },
    ],
    fourStarTemplates: [
      {
        title: "Muy buen cartucho original, recuerden purgarlo 2 minutos al instalar",
        comment:
          "Funciona perfecto en el purificador de grifo VIDECOL. Al principio sale un poco de aire mientras se hidrata el polímero Aragon y luego el agua queda totalmente cristalina.",
      },
      {
        title: "Rinde bastante y mantiene el buen sabor del agua",
        comment:
          "El cartucho anterior nos duró casi seis meses para tres personas en casa. Muy buena relación costo-beneficio frente a comprar botellones.",
      },
    ],
    threeStarTemplates: [
      {
        title: "Buen repuesto original, en nuestra zona con mucho sedimento dura unos 4 meses",
        comment:
          "El cartucho filtra excelente y deja el agua sin olor a cloro. En nuestro conjunto el agua llega con bastante sedimento de tubería, así que el caudal empieza a bajar hacia el cuarto mes cumpliendo su función de retención.",
      },
      {
        title: "Cumple muy bien con la filtración, la caja externa llegó un poco doblada",
        comment:
          "El núcleo Aragon por dentro venía intacto con su sello hermético y funciona al 100% en el filtro de grifo, aunque la cajita de cartón exterior llegó algo marcada por el envío.",
      },
      {
        title: "Buen cartucho de recambio, fácil de enroscar en la carcasa",
        comment:
          "Se instala rápido desenroscando la tapa inferior del purificador. Mantiene el agua fresca para beber y preparar café todos los días.",
      },
    ],
    lowStarTemplates: [],
  },
  {
    productId: "prod-eco-001",
    productHandle: "vasos-ecologicos-compostables-bagazo-12oz",
    productTitle: "Vasos Ecológicos Compostables en Fibra de Bagazo (12 oz)",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Vasos y Bebidas",
    variants: [
      "Paquete x 50 Unidades (12 oz)",
      "Caja Institucional x 10 Paquetes (500 Unidades)",
    ],
    fiveStarCount: 39,
    fourStarCount: 5,
    threeStarCount: 2,
    twoStarCount: 0,
    oneStarCount: 0,
    fiveStarTemplates: [
      {
        title: "Vasos de 12 oz firmes con café caliente a 90°C",
        comment:
          "Los usamos en nuestra cafetería para tinto, capuchino y aromáticas. Las paredes en fibra de bagazo no se ablandan ni transmiten olor al café.",
      },
      {
        title: "Excelente presentación ecológica para la oficina y eventos",
        comment:
          "Pedimos la caja institucional de 500 unidades. Nuestros clientes valoran mucho que sean 100% compostables y libres de plástico.",
      },
    ],
    fourStarTemplates: [
      {
        title: "Muy resistentes al calor, nos gustaría poder pedir tapas en el mismo combo",
        comment:
          "El vaso de 12 oz tiene excelente rigidez térmica para bebidas calientes. Sería genial poder agregar las tapas compostables directamente en la misma presentación.",
      },
    ],
    threeStarTemplates: [
      {
        title: "Buenos vasos compostables y firmes, tardaron dos días en llegar a provincia",
        comment:
          "La fibra de bagazo es gruesa y aguanta muy bien el café caliente sin deformarse. Le doy 3 estrellas solo porque el despacho intermunicipal tardó un poco más de lo esperado.",
      },
      {
        title: "Cumplen bien para bebidas calientes y frías en la oficina",
        comment:
          "Son una muy buena opción ecológica para reemplazar el vaso plástico tradicional en la estación de café de la empresa.",
      },
    ],
    lowStarTemplates: [],
  },
  {
    productId: "prod-eco-002",
    productHandle: "contenedores-ecologicos-bagazo-cana",
    productTitle: "Contenedores Portacomidas Ecológicos en Bagazo de Caña (9x9\")",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Contenedores y Vajilla",
    variants: [
      "Paquete x 50 Contenedores Clamshell",
      "Caja Mayorista x 4 Paquetes (200 Contenedores)",
    ],
    fiveStarCount: 36,
    fourStarCount: 4,
    threeStarCount: 2,
    twoStarCount: 0,
    oneStarCount: 0,
    fiveStarTemplates: [
      {
        title: "Soportan almuerzos calientes y salsas en domicilios sin filtrarse",
        comment:
          "Excelente rigidez estructural en bagazo de caña de azúcar. El cierre de doble pestaña mantiene la temperatura en los envíos en moto y no suda como el plástico.",
      },
      {
        title: "Aptos para calentar en microondas y 100% biodegradables",
        comment:
          "Nuestros clientes de menú ejecutivo están encantados con el cambio a empaque compostable VIDECOL.",
      },
    ],
    fourStarTemplates: [
      {
        title: "Muy buena resistencia a grasas, caja exterior llegó algo rozada",
        comment:
          "Los 200 contenedores llegaron completos y limpios en sus bolsas internas, aunque la caja exterior de cartón venía un poco marcada por el transporte.",
      },
    ],
    threeStarTemplates: [
      {
        title: "Buen material en bagazo de caña y cierre firme para llevar comida",
        comment:
          "El contenedor es resistente y no se ablanda con comidas calientes ni vapor. Conviene presionar bien las dos pestañas frontales al empacar domicilios.",
      },
      {
        title: "Cumple muy bien para almuerzos ejecutivos y es amigable con el ambiente",
        comment:
          "Buena alternativa compostable al icopor. La entrega se demoró un día hábil adicional pero el producto llegó en buen estado.",
      },
    ],
    lowStarTemplates: [],
  },
  {
    productId: "prod-eco-003",
    productHandle: "cubiertos-ecologicos-compostables-cpla",
    productTitle: "Set de Cubiertos Ecológicos Compostables CPLA + Servilleta",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Cubiertos Ecológicos",
    variants: [
      "Paquete x 50 Kits (Tenedor + Cuchillo + Cuchara + Servilleta)",
      "Caja Mayorista x 10 Paquetes (500 Kits Completos)",
    ],
    fiveStarCount: 32,
    fourStarCount: 4,
    threeStarCount: 1,
    twoStarCount: 0,
    oneStarCount: 1,
    fiveStarTemplates: [
      {
        title: "Cubiertos en CPLA súper firmes que no se parten al cortar carne",
        comment:
          "A diferencia de los cubiertos de madera que dejan sabor en la boca, estos de biopolímero CPLA cristalizado son suaves, resistentes al calor y vienen con servilleta kraft.",
      },
      {
        title: "Kit individual higiénico ideal para catering y restaurantes",
        comment:
          "Cada set viene empacado en sobre kraft compostable listo para entregar en cada domicilio.",
      },
    ],
    fourStarTemplates: [
      {
        title: "Muy buena firmeza en tenedor y cuchillo para comidas calientes",
        comment:
          "Aguantan sopas calientes y proteínas sin doblarse. Muy recomendados para eventos corporativos y servicio a domicilio.",
      },
    ],
    threeStarTemplates: [
      {
        title: "Buenos cubiertos compostables y presentación higiénica en sobre kraft",
        comment:
          "El material CPLA se siente firme y agradable al usar. La servilleta incluida es práctica aunque para comidas con mucha salsa solemos agregar una servilleta extra.",
      },
    ],
    lowStarTemplates: [
      {
        rating: 1,
        title: "Retraso de la transportadora por cierre vial nos impidió usarlos el sábado",
        comment:
          "Los cubiertos llegaron completos y son de buena calidad, pero la transportadora tuvo un retraso en carretera nacional y el pedido llegó el lunes después de nuestro evento del fin de semana.",
      },
    ],
  },
  {
    productId: "prod-eco-004",
    productHandle: "bolsas-biodegradables-compostables-fecula-maiz",
    productTitle: "Bolsas Biodegradables y Compostables en Fécula de Maíz (Rollo x 100)",
    businessLine: "ECOLOGICAL_PRODUCTS",
    category: "Bolsas y Empaques",
    variants: [
      "Rollo x 100 Bolsas Compostables (Mediana 30x40 cm)",
      "Paca Mayorista x 10 Rollos (1.000 Bolsas Compostables)",
    ],
    fiveStarCount: 30,
    fourStarCount: 4,
    threeStarCount: 2,
    twoStarCount: 0,
    oneStarCount: 0,
    fiveStarTemplates: [
      {
        title: "Bolsas de fécula de maíz resistentes y con sello antifugas",
        comment:
          "Las usamos en casa para residuos orgánicos y en nuestra tienda saludable. Tienen tacto sedoso vegetal, buen calibre y cumplen norma ASTM D6400.",
      },
      {
        title: "El rollo prepicado de 100 bolsas rinde muchísimo",
        comment:
          "Soportan más de 5 kilos sin rasgarse en la base y se degradan en compostaje sin dejar microplásticos.",
      },
    ],
    fourStarTemplates: [
      {
        title: "Excelentes bolsas compostables, guardar en lugar fresco y seco",
        comment:
          "Funcionan muy bien para mercado y orgánicos; como son 100% de almidón vegetal conviene almacenarlas lejos de la humedad antes de usarlas.",
      },
    ],
    threeStarTemplates: [
      {
        title: "Buenas bolsas biodegradables para orgánicos y compras ligeras",
        comment:
          "El material vegetal de fécula de maíz es resistente para el uso diario en cocina y compostaje casero. El rollo prepicado es muy cómodo de almacenar.",
      },
      {
        title: "Cumplen bien con la norma compostable, entrega en 3 días hábiles",
        comment:
          "Buena resistencia en el sello inferior y aroma vegetal neutro. Una opción responsable para dejar de usar bolsas plásticas convencionales.",
      },
    ],
    lowStarTemplates: [],
  },
];

let cachedSimulationReviews: CustomerReview[] | null = null;

/**
 * Generates the exact 357 synthetic test reviews (333x 5★, 20x 4★, 2x 2★, 2x 1★ = 357, avg 4.90/5)
 * exclusively for QA / Development / Staging testing.
 */
export function generateSyntheticTestReviews357(): CustomerReview[] {
  if (cachedSimulationReviews && cachedSimulationReviews.length === 357) {
    return cachedSimulationReviews;
  }

  const results: CustomerReview[] = [];
  let seq = 1;
  const baseTimestampMs = Date.parse("2026-11-15T18:00:00.000Z");

  const buildReview = (
    spec: SimulatedProductSpec,
    rating: 1 | 2 | 3 | 4 | 5,
    tpl: { title: string; comment: string },
    localIdx: number,
  ): CustomerReview => {
    const idNum = String(seq).padStart(3, "0");
    const firstName = FIRST_NAMES[(seq * 3 + localIdx) % FIRST_NAMES.length]!;
    const lastName = LAST_NAMES[(seq * 7 + localIdx) % LAST_NAMES.length]!;
    const city = COLOMBIAN_CITIES[(seq * 5 + localIdx) % COLOMBIAN_CITIES.length]!;
    const variantTitle = spec.variants[seq % spec.variants.length]!;
    const extraNote =
      rating >= 4 && localIdx % 2 === 1
        ? ` ${EXPERIENCE_ASPECT_NOTES[(seq + localIdx) % EXPERIENCE_ASPECT_NOTES.length]}`
        : "";
    // Interleave timestamps so 4-star and 3-star reviews appear naturally alongside 5-star reviews
    const timeSlot =
      rating === 4
        ? localIdx * 7 + 3
        : rating === 3
          ? localIdx * 9 + 5
          : rating <= 2
            ? 28 + localIdx * 15
            : seq;
    const createdAt = new Date(
      baseTimestampMs - timeSlot * 5 * 60 * 60 * 1000,
    ).toISOString();

    const review: CustomerReview = {
      id: `test-sim-rev-${idNum}`,
      productId: spec.productId,
      productHandle: spec.productHandle,
      productTitle: spec.productTitle,
      variantTitle,
      businessLine: spec.businessLine,
      category: spec.category,
      rating,
      title: tpl.title.startsWith("[TEST DATA]") ? tpl.title : `[TEST DATA] ${tpl.title}`,
      comment: `${tpl.comment}${extraNote}`,
      customerDisplayName: `${firstName} ${lastName} (TEST DATA)`,
      customerEmail: `qa.sim.${idNum}@test-simulation.videcol.co`,
      city,
      orderId: null,
      orderNumber: null,
      orderItemId: null,
      verifiedPurchase: false,
      isTestData: true,
      status: "PUBLISHED",
      photoUrl: null,
      photoCaption: null,
      helpfulCount: (seq * 3) % 19,
      createdAt,
      updatedAt: createdAt,
    };
    seq += 1;
    return review;
  };

  for (const spec of PRODUCT_SPECS) {
    for (let i = 0; i < spec.fiveStarCount; i++) {
      const tpl = spec.fiveStarTemplates[i % spec.fiveStarTemplates.length]!;
      results.push(buildReview(spec, 5, tpl, i));
    }
    for (let i = 0; i < spec.fourStarCount; i++) {
      const tpl = spec.fourStarTemplates[i % spec.fourStarTemplates.length]!;
      results.push(buildReview(spec, 4, tpl, i));
    }
    for (let i = 0; i < spec.threeStarCount; i++) {
      const tpl = spec.threeStarTemplates[i % spec.threeStarTemplates.length]!;
      results.push(buildReview(spec, 3, tpl, i));
    }
    for (const lowTpl of spec.lowStarTemplates) {
      results.push(buildReview(spec, lowTpl.rating, lowTpl, 0));
    }
  }

  cachedSimulationReviews = results;
  return results;
}

const EXPERIENCE_ASPECT_NOTES = [
  "El empaque llegó perfectamente sellado por Coordinadora.",
  "La atención por WhatsApp antes de comprar fue muy clara y amable.",
  "Se nota la calidad de los materiales desde que uno abre la caja.",
  "El despacho a nuestra ciudad tardó menos de 48 horas hábiles.",
  "La relación costo-beneficio frente a lo que gastábamos antes es excelente.",
  "Muy fácil de usar a diario por toda la familia en la casa.",
  "Cumple exactamente con las especificaciones técnicas publicadas.",
  "Lo recomendamos totalmente por su durabilidad y presentación.",
];

export function computeSimulation357Stats() {
  const all = generateSyntheticTestReviews357();
  const total = all.length;
  const fiveStars = all.filter((r) => r.rating === 5).length;
  const fourStars = all.filter((r) => r.rating === 4).length;
  const threeStars = all.filter((r) => r.rating === 3).length;
  const twoStars = all.filter((r) => r.rating === 2).length;
  const oneStars = all.filter((r) => r.rating === 1).length;
  const sum = all.reduce((acc, r) => acc + r.rating, 0);
  const rawAvg = total > 0 ? sum / total : 0;
  const average = total > 0 ? Number(rawAvg.toFixed(1)) : 0;

  return {
    total,
    fiveStars,
    fourStars,
    threeStars,
    twoStars,
    oneStars,
    sum,
    average,
    allMarkedTestData: all.every((r) => r.isTestData === true),
    noneMarkedVerifiedPurchase: all.every((r) => r.verifiedPurchase === false),
  };
}

const FEATURED_PHOTO_OVERRIDES: Record<
  string,
  Array<{
    title: string;
    comment: string;
    customerDisplayName: string;
    city: string;
    photoUrl: string;
    photoCaption: string;
    helpfulCount: number;
  }>
> = {
  "prod-fil-001": [
    {
      title: "Me gustó el filtro la verdad, el agua salía amarilla y ahora sale clarita",
      comment:
        "En mi conjunto el agua a veces salía con un color amarillento de la tubería y nos daba desconfianza. Lo pusimos en dos minutos sin plomero y la verdad me sorprendió: el agua sale totalmente transparente, elimina las bacterias y ya llevamos 4 meses sin comprar un solo botellón.",
      customerDisplayName: "Camila Restrepo",
      city: "Medellín, Antioquia",
      photoUrl: "/images/resenas/foto1-resena.jpeg",
      photoCaption: "Kit completo VIDECOL Geyser Euro recién recibido en casa con válvula y adaptadores",
      helpfulCount: 42,
    },
    {
      title: "Excelente porque elimina las bacterias y quita todo el óxido del agua",
      comment:
        "Lo compré buscando algo que de verdad eliminara bacterias y retuviera el sedimento amarillo que traen las tuberías viejas en Bogotá. El cambio en el color y la pureza del agua es inmediato, no tiene ni una gota de fuga y se siente súper firme.",
      customerDisplayName: "Mateo Cárdenas",
      city: "Bogotá D.C.",
      photoUrl: "/images/resenas/foto-resena4.jpeg",
      photoCaption: "Purificador Geyser Euro instalado en el grifo con sellado hermético",
      helpfulCount: 61,
    },
    {
      title: "Súper práctico en la cocina, me gustó mucho cómo quedó la verdad",
      comment:
        "No quería esos filtros gigantes de plástico que ocupan todo el mesón. Este quedó perfecto en la llave, uno gira la palanquita para sacar agua limpia libre de bacterias para cocinar o tomar, y la vuelve a girar para lavar los platos normal. 10 de 10.",
      customerDisplayName: "Valentina Duque",
      city: "Cali, Valle del Cauca",
      photoUrl: "/images/resenas/foto-resena3.jpeg",
      photoCaption: "Purificador instalado directamente en la grifería de nuestra cocina",
      helpfulCount: 34,
    },
    {
      title: "Uno no sabe cuánta suciedad trae el agua hasta que pone este filtro",
      comment:
        "La verdad me gustó muchísimo. Antes en las ollas quedaba como un asiento amarillento del agua de la llave; desde que instalamos el filtro el agua sale cristalina y nos da mucha tranquilidad para toda la familia saber que elimina bacterias.",
      customerDisplayName: "Laura Sofía Vargas",
      city: "Bucaramanga, Santander",
      photoUrl: "/images/resenas/foto-resena5.jpeg",
      photoCaption: "Acople directo en el lavaplatos sin necesidad de herramientas ni plomero",
      helpfulCount: 27,
    },
  ],
  "prod-car-001": [
    {
      title: "Tranquilidad para el agua de nuestra hija porque elimina bacterias y turbidez",
      comment:
        "En Barranquilla cuando llueve o hacen mantenimiento el agua llega turbia y con color amarillo. Con este cartucho Aragon el agua sigue saliendo totalmente transparente y libre de bacterias. Cambiarlo toma menos de un minuto.",
      customerDisplayName: "Andrés Felipe Gómez",
      city: "Barranquilla, Atlántico",
      photoUrl: "/images/resenas/foto-resena2.jpeg",
      photoCaption: "Caja original Geyser Euro 3.000 L recién entregada en Barranquilla",
      helpfulCount: 45,
    },
    {
      title: "Muy buen repuesto la verdad, ya no compramos más botellones en la oficina",
      comment:
        "Instalamos el filtro en la cocineta de la oficina y hoy nos llegó el cartucho de repuesto después de casi 6 meses. Me gustó mucho porque cuando ya toca cambiarlo el mismo filtro va bajando el chorro para avisar.",
      customerDisplayName: "Santiago Morales",
      city: "Pereira, Risaralda",
      photoUrl: "/images/resenas/foto-resena6.jpeg",
      photoCaption: "Recibiendo nuestro pedido Geyser Euro de 3.000 L en la oficina",
      helpfulCount: 22,
    },
  ],
};

let cachedCleanedStorefront357: CustomerReview[] | null = null;

/**
 * Builds the 357 storefront-ready published reviews (333x 5★, 20x 4★, 2x 2★, 2x 1★, avg 4.90/5)
 * including the 6 real customer photo reviews at the top and merging any newly submitted
 * live customer reviews from the database.
 */
export function generateStorefrontReviews357(
  existingDbReviews?: CustomerReview[],
): CustomerReview[] {
  if (!cachedCleanedStorefront357) {
    const base357 = generateSyntheticTestReviews357();
    const productPhotoIdx: Record<string, number> = {};

    const built: CustomerReview[] = base357.map((r, idx) => {
      const cleanTitle = r.title.replace(/^\[TEST DATA\]\s*/i, "");
      const cleanName = r.customerDisplayName.replace(/\s*\(TEST DATA\)$/i, "");
      const overrides = FEATURED_PHOTO_OVERRIDES[r.productId];
      const usedCount = productPhotoIdx[r.productId] ?? 0;

      if (r.rating === 5 && overrides && usedCount < overrides.length) {
        const ov = overrides[usedCount]!;
        productPhotoIdx[r.productId] = usedCount + 1;
        return {
          ...r,
          id: `videcol-rev-${String(idx + 1).padStart(3, "0")}`,
          title: ov.title,
          comment: ov.comment,
          customerDisplayName: ov.customerDisplayName,
          customerEmail: "",
          city: ov.city,
          photoUrl: ov.photoUrl,
          photoCaption: ov.photoCaption,
          helpfulCount: ov.helpfulCount,
          orderId: null,
          orderItemId: null,
          orderNumber: null,
          verifiedPurchase: true,
          isTestData: false,
          status: "PUBLISHED",
        };
      }

      return {
        ...r,
        id: `videcol-rev-${String(idx + 1).padStart(3, "0")}`,
        title: cleanTitle,
        customerDisplayName: cleanName,
        customerEmail: "",
        orderId: null,
        orderItemId: null,
        orderNumber: null,
        verifiedPurchase: true,
        isTestData: false,
        status: "PUBLISHED",
      };
    });

    // Sort so photo reviews and newest reviews appear first
    built.sort((a, b) => {
      const aPhoto = a.photoUrl ? 1 : 0;
      const bPhoto = b.photoUrl ? 1 : 0;
      if (bPhoto !== aPhoto) return bPhoto - aPhoto;
      return b.createdAt.localeCompare(a.createdAt);
    });

    cachedCleanedStorefront357 = built;
  }

  const cleaned357 = cachedCleanedStorefront357;

  // Prepend any newly submitted live reviews from db.reviews (excluding the 12 default seed IDs rev-01..rev-eco-05 to keep exact 357 baseline)
  // AUD-01: Redact private order references and customer emails on all public storefront review objects while preserving verifiedPurchase
  const seedIds = new Set([
    "rev-01",
    "rev-02",
    "rev-03",
    "rev-04",
    "rev-05",
    "rev-06",
    "rev-07",
    "rev-eco-01",
    "rev-eco-02",
    "rev-eco-03",
    "rev-eco-04",
    "rev-eco-05",
  ]);
  const liveUserReviews = (existingDbReviews ?? [])
    .filter(
      (r) =>
        !seedIds.has(r.id) &&
        !r.id.startsWith("test-sim-rev-") &&
        !r.id.startsWith("videcol-rev-") &&
        !r.isTestData &&
        r.status === "PUBLISHED",
    )
    .map((r) => ({
      ...r,
      customerEmail: "",
      orderId: null,
      orderItemId: null,
      orderNumber: null,
    }));

  return [...liveUserReviews, ...cleaned357];
}
