/**
 * Candidatos a reemplazo · MOTOR (puro).
 *
 * Pedido de Jahnn (24-sep-2026): un apartado "muy visual y claro" en Grupo →
 * Productos que clasifique qué productos no nos convienen, cómo han ido en
 * ventas y rentabilidad por meses y semanas, y ayude a decidir qué sacar de
 * carta y cuándo — sabiendo que Fonavi y Centro venden la misma carta.
 *
 * Es un modelo de decisión con reglas A LA VISTA (filosofía del Centro de
 * Comando: cada número tiene de dónde sale). Cada producto recibe puntos de
 * riesgo por cuatro señales, medidas en los últimos 3 meses con datos de
 * cada sede (por día, para que un mes a medias no parezca una caída):
 *
 *   · VENDE POCO   — está en el 20% de la carta que menos factura por día Y
 *                    vende menos de la mitad que el producto típico (35 pts;
 *                    hasta el 35% y bajo el típico suma 20).
 *   · DEJA POCO    — su ganancia por día (unidades × (precio − costo)) está en
 *                    el 20% más bajo y es menos de la mitad de la típica (25
 *                    pts; hasta el 35% suma 12). Si pierde plata en cada venta, 30.
 *   · VIENE CAYENDO — el último mes vendió por día 40% menos que el promedio de
 *                    los dos anteriores (25 pts; 20% menos suma 15).
 *   · ROTA LENTO   — menos de 3 unidades por semana (15 pts; menos de 7 suma 8).
 *
 * 55 puntos o más en una sede = candidato ahí; de 35 a 54 = en observación.
 * No se juzgan: los productos nuevos (menos de 2 meses vendiéndose) ni los
 * acompañamientos (huevos, humitas, porciones: se venden como complemento
 * de otro plato). "Viene cayendo" solo cuenta si antes vendía al menos 6 al
 * mes: de 2 a 1 unidad no es una caída, es ruido. "Dejó de venderse" pide
 * dos meses seguidos sin ventas (un mes a medias no alcanza).
 *
 * Archivar (pedido de Jahnn, 24-sep-2026: "que sea más aplicativo"): cuando
 * Jahnn confirma que un producto ya no se vende o que ya lo sacó de carta,
 * lo archiva y deja de aparecer. Si vuelve a venderse en un mes POSTERIOR al
 * del archivo, reaparece marcado "volvió a venderse" (un producto de
 * temporada no queda escondido por error).
 *
 * Decisiones sobre "Sacar de carta" (pedido de Jahnn, 24-sep-2026):
 *   · Cuánto se pierde al sacarlo: venta y ganancia de un mes (30 días) entre
 *     las sedes. Es el techo: parte de esa venta se pasa a otros productos.
 *   · Programar la salida (fecha + reemplazo opcional): el producto sigue en la
 *     lista con su fecha; cumplida la fecha, avisa para archivarlo.
 *   · Mantener con motivo: sale de la lista por 3 meses y vuelve a evaluarse.
 *   · El reemplazo queda guardado al archivar, y se compara cuánto vende hoy
 *     contra cuánto vendía el producto que se sacó.
 *
 * Decisión de Jahnn: las dos cafeterías deciden JUNTAS.
 *   · Candidato en las dos           → Sacar de carta, en el próximo cambio de carta.
 *   · Candidato en una, flojo en otra → Preparar reemplazo, decidir en 4 semanas.
 *   · Candidato en una, bien en otra  → Revisar en esa sede (precio, vitrina, oferta).
 *   · Flojo en las dos               → En observación.
 */

import type { Familia } from "./panorama";
import { claveByte, enlazarCosto, palabras, type CostoCarta } from "./costos-carta";
import { calcularTendencia, type PuntoDia, type Tendencia } from "./tendencia";
import type { CartaSede, ProductoMatriz } from "./matriz-carta";

export type MesCandidatos = {
  month: string;
  /** Días que cubre lo cargado del mes. */
  dias: number;
  /** Un mes con carga parcial subida como completa no se usa (ver trimestral.ts). */
  sospechoso: boolean;
  carta: { nombre: string; familia: Familia; unidades: number; ingresos: number }[];
};

export type SemanaCandidatos = {
  desde: string;
  hasta: string;
  dias: number;
  productos: { nombre: string; unidades: number; ingresos: number }[];
};

export type SedeCandidatos = {
  businessId: number;
  sede: string;
  meses: MesCandidatos[];
  semanas: SemanaCandidatos[];
};

export type Senal = "vende-poco" | "deja-poco" | "pierde" | "cayendo" | "rota-lento";

export type ProductoEnSede = {
  businessId: number;
  sede: string;
  /** Ventas y unidades por día de cada mes (0 si no vendió). `completo` = el mes tiene al menos 25 días cargados. */
  porMes: { month: string; ventaDia: number; unidadesDia: number; ingresos: number; unidades: number; dias: number; completo: boolean }[];
  /** Cómo viene la demanda a lo largo de los meses (ver tendencia.ts). */
  tendencia: Tendencia;
  /** Producto nuevo en su período de prueba (3 meses): no se juzga todavía (ver pruebaDe). */
  prueba: PruebaProducto | null;
  /** Unidades por día en la ventana de decisión (más fino que unidadesSemana, que se redondea). */
  unidadesDia: number;
  /** Unidades por semana de las semanas guardadas (vacío hasta que haya cargas semanales). */
  porSemana: { desde: string; hasta: string; unidades: number; ingresos: number }[];
  ventaDia: number;
  unidadesSemana: number;
  precio: number | null;
  costo: number | null;
  margenUnidad: number | null;
  margenPct: number | null;
  gananciaDia: number | null;
  /** % respecto del promedio de los dos meses anteriores (null si no hay con qué comparar). */
  variacion: number | null;
  /** 0 = el que menos vende de la carta de la sede, 1 = el que más. */
  percentilVenta: number;
  percentilGanancia: number | null;
  puntos: number;
  senales: Senal[];
  estado: "candidato" | "observar" | "bien" | "nuevo" | "dejo-de-venderse" | "acompanamiento";
};

export type Veredicto = "sacar" | "preparar" | "revisar" | "observar" | "confirmar";

export type OrigenCarta = "tienda" | "atelier" | "reventa" | "por-definir";

/**
 * Lo que cuesta MANTENER un producto en la carta, más allá de cuánto vende (8-oct-2026): lo que
 * se prepara en tienda usa tiempo de barra o cocina; lo que hace Atelier, un turno de producción;
 * una reventa solo ocupa vitrina. Cada insumo propio (que nada más usa) suma: se vence o se oxida
 * esperando una venta.
 */
export function esfuerzoDe(carta: Pick<CostoCarta, "origen" | "insumos"> | null): { origen: OrigenCarta | null; exclusivos: string[]; esfuerzo: number } {
  const o = (carta?.origen ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const origen: OrigenCarta | null = !carta?.origen ? null
    : o.startsWith("cafeter") ? "tienda" : o.startsWith("atelier") ? "atelier" : o.startsWith("extern") ? "reventa" : "por-definir";
  const exclusivos = (carta?.insumos ?? []).filter((i) => i.exclusivo).map((i) => i.nombre);
  const base = origen === "tienda" ? 3 : origen === "atelier" ? 2 : origen === "reventa" ? 0 : 1;
  return { origen, exclusivos, esfuerzo: base + Math.min(exclusivos.length, 2) * 0.5 };
}

/** Lo que conviene hacer con el producto mirando cuánto cuesta MANTENERLO, no solo cuánto vende. */
export type Lectura = { tipo: "sacar" | "mantener" | "revisar"; porQue: string };

/**
 * Insumos que se echan a perder pronto (fruta, helado, lácteos frescos, proteínas, verduras). Es una lista por palabras
 * del nombre del insumo: se revisa con Jahnn. «En caja», «en polvo» y «en bolsa» duran: no cuentan.
 */
const INSUMO_PERECIBLE = /papaya|pl[aá]tano|fresa|ar[aá]ndano|pi[nñ]a|mango|lim[oó]n|naranja|palta|tomate|lechuga|espinaca|cebolla|zanahoria|manzana|durazno|uva|granada|helado|queso|yogur|crema de leche|pollo|jam[oó]n|pavo|carne|lomo|roast|tocino|huevo|pan |leche fresca/i;
const DURA = /\b(en caja|en polvo|en bolsa|en lata|en grano|jarabe|zumo)\b/i;
export const insumoPerecible = (nombre: string) => INSUMO_PERECIBLE.test(nombre) && !DURA.test(nombre);

/** Reventas que se vencen pronto: no entran en «dura mucho» aunque se compren hechas. */
const PERECIBLE = /humita|caf[eé] pasado|cold brew|jugo|leche|bebida vegetal|huevo|fruta|ensalada|yogur/i;

/**
 * La decisión de Jahnn (nov-2026): lo que producimos (insumos, tiempo, energía, se pierde) se saca si rota poco;
 * lo que se compra hecho y dura mucho se mantiene en el exhibidor aunque rote poco, sobre todo si el mismo
 * insumo se usa en nuestras preparaciones (la bolsita de infusión sirve también para la infusión en taza).
 */
export function lecturaDe(c: { nombre: string; veredicto: Veredicto; origen: OrigenCarta | null; exclusivos: string[]; insumos?: { nombre: string; exclusivo: boolean }[] | null; enCarta?: boolean | null }): Lectura | null {
  if (c.veredicto === "confirmar") return null;
  const flojo = c.veredicto === "sacar" || c.veredicto === "preparar";
  if (c.origen === "reventa") {
    if (PERECIBLE.test(c.nombre)) return { tipo: flojo ? "sacar" : "revisar", porQue: "Lo compras hecho, pero se vence pronto: si no rota, se pierde." };
    if (c.exclusivos.length > 0) return { tipo: "revisar", porQue: `Lo compras hecho, pero tiene insumo propio (${c.exclusivos.slice(0, 2).join(", ")}): mira si vale la pena.` };
    const compartidos = (c.insumos ?? []).filter((i) => !i.exclusivo).map((i) => i.nombre);
    return {
      tipo: "mantener",
      porQue: compartidos.length > 0
        ? `Lo compras hecho, dura mucho y el mismo insumo lo usas en tus preparaciones (${compartidos.slice(0, 2).join(", ")}): tenerlo en el exhibidor no te cuesta.`
        : "Lo compras hecho, dura mucho y no te quita tiempo ni insumos: solo ocupa un lugar del exhibidor.",
    };
  }
  // Lo que preparas en tienda con insumos que duran y que usas en otros productos (los cafés base): mantenerlo casi no cuesta.
  if (c.origen === "tienda" && (c.insumos?.length ?? 0) > 0 && c.exclusivos.length === 0 && !c.insumos!.some((i) => insumoPerecible(i.nombre))) {
    return { tipo: "mantener", porQue: "Lo preparas en tienda, pero todos sus insumos duran y los usas en otros productos: mantenerlo casi no te cuesta, y sacarlo no te ahorra ninguna compra." };
  }
  if (c.origen === "tienda" || c.origen === "atelier") {
    const quien = c.origen === "atelier" ? "Lo produce Atelier" : "Lo preparas en tienda";
    const extra = c.exclusivos.length > 0 ? `, con ${c.exclusivos.length === 1 ? "un insumo" : `${c.exclusivos.length} insumos`} que solo usa este producto` : "";
    return flojo
      ? { tipo: "sacar", porQue: `${quien}${extra}: gasta insumos, tiempo y energía, y se pierde si no se vende.` }
      : { tipo: "revisar", porQue: `${quien}${extra}. Está flojo en una sede: antes de sacarlo, mira qué pasa ahí.` };
  }
  return { tipo: flojo ? "sacar" : "revisar", porQue: "Falta saber de dónde sale (cafetería, Atelier o reventa): sube el Excel de pricing para afinar esta lectura." };
}

export type Candidato = {
  clave: string;
  nombre: string;
  familia: Familia;
  veredicto: Veredicto;
  /** Promedio de puntos de riesgo entre las sedes donde se vende. */
  puntos: number;
  cuando: string;
  razon: string;
  /** Sede a revisar cuando el problema es de una sola. */
  sedeRevisar: string | null;
  sedes: ProductoEnSede[];
  /** El que mejor le va en su familia, como referencia para el reemplazo. */
  referencia: { nombre: string; gananciaDia: number | null; ventaDia: number } | null;
  costoEnlazado: "manual" | "nombre" | null;
  /** De dónde sale, según el Excel de pricing: se prepara en tienda, lo hace Atelier o es reventa. */
  origen: OrigenCarta | null;
  /** Insumos que solo usa este producto (sin empaques): sacarlo libera esa compra y esa merma. */
  exclusivos: string[];
  /** Cuánto cuesta mantenerlo en la carta, de 0 (reventa) a 4 (tienda + insumos propios). */
  esfuerzo: number;
  /** true = está en la carta que ve el cliente; false = solo exhibidor; null = no se sabe (hoja «Carta» del Excel). */
  enCarta: boolean | null;
  /** Sección de la carta que ve el cliente. */
  seccion: string | null;
  /** Insumos perecibles que usa y qué otros productos de la carta los siguen usando (si no hay otros, sacarlo elimina esa compra). */
  compras: { insumo: string; otros: string[] }[];
  /** Qué hacer según lo que cuesta mantenerlo (null si solo falta confirmar). */
  lectura: Lectura | null;
  /** Lo había archivado y volvió a venderse después. */
  volvioAVenderse: Archivado | null;
  /** Si se saca: venta y ganancia de un mes entre las sedes (ganancia null si falta el costo en alguna). */
  impactoMes: { venta: number; ganancia: number | null };
  /** Salida programada (solo "Sacar de carta"). */
  plan: { fechaSalida: string; reemplazo: string | null; vencida: boolean } | null;
  /** Fonavi contra Centro: ¿el problema es de una sede o del producto? (null si se vende en una sola). */
  comparacionSedes: ComparacionSedes | null;
  /** Solo "Preparar reemplazo": plazo para decidir y reemplazo anotado (lo agrega la action). */
  seguimiento?: { plazo: ReturnType<typeof plazoDe> | null; reemplazo: string | null } | null;
};

export type ComparacionSedes = {
  fuerte: string;
  floja: string;
  /** Cuántas veces más vende por día la sede fuerte. */
  veces: number;
  /** % que se cobra de más (+) o de menos (−) en la sede floja respecto de la fuerte. */
  difPrecioPct: number | null;
  /** Una línea: dónde parece estar el problema. */
  conclusion: string;
};

/**
 * ¿Es la sede o es el producto? Si una vende 2 veces o más que la otra, el
 * problema parece de la sede floja (vitrina, cómo se ofrece, precio); si
 * venden parecido y poco, es el producto.
 */
export function compararSedes(sedes: (Pick<ProductoEnSede, "sede" | "ventaDia" | "precio"> & Partial<Pick<ProductoEnSede, "estado" | "variacion">>)[]): ComparacionSedes | null {
  if (sedes.length !== 2) return null;
  const [a, b] = [...sedes].sort((x, y) => y.ventaDia - x.ventaDia);
  const veces = b.ventaDia > 0 ? Math.round((a.ventaDia / b.ventaDia) * 10) / 10 : null;
  const difPrecioPct = a.precio && b.precio ? Math.round(((b.precio - a.precio) / a.precio) * 100) : null;
  const precioTxt = difPrecioPct !== null && Math.abs(difPrecioPct) >= 10
    ? ` En ${b.sede} se cobra ${Math.abs(difPrecioPct)}% ${difPrecioPct > 0 ? "más" : "menos"}.`
    : "";
  // La sede marcada como floja vende igual o más que la otra: lo que preocupa
  // no es cuánto vende sino que viene cayendo (Agua San Luis en Centro, set-26).
  const marcada = sedes.filter((x) => x.estado === "candidato");
  if (marcada.length === 1 && marcada[0] === a && (a.variacion ?? 0) <= -20) {
    return {
      fuerte: a.sede, floja: a.sede, veces: veces ?? 0, difPrecioPct,
      conclusion: `En ${a.sede} vende igual o más que en ${b.sede}; lo que preocupa es que viene cayendo (${a.variacion}%). Revisa qué cambió en ${a.sede}.`,
    };
  }
  const conclusion = veces === null
    ? `En ${b.sede} casi no se vende: el problema parece ser de ${b.sede} (vitrina, cómo se ofrece).${precioTxt}`
    : veces >= 2
      ? `Se vende ${veces}× más en ${a.sede}: el problema parece ser de ${b.sede} (vitrina, cómo se ofrece).${precioTxt}`
      : `Vende parecido en las dos, y poco: el problema es el producto. Prepara el reemplazo.${precioTxt}`;
  return { fuerte: a.sede, floja: b.sede, veces: veces ?? 0, difPrecioPct, conclusion };
}

/** Plazo de "Preparar reemplazo": 4 semanas desde que entró a la lista. */
export const DIAS_PARA_DECIDIR = 28;

export function plazoDe(desde: string, hoy: string): { desde: string; vence: string; diasRestantes: number; vencido: boolean } {
  const d = new Date(`${desde}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + DIAS_PARA_DECIDIR);
  const vence = d.toISOString().slice(0, 10);
  const diasRestantes = Math.round((Date.parse(`${vence}T12:00:00Z`) - Date.parse(`${hoy}T12:00:00Z`)) / 86_400_000);
  return { desde, vence, diasRestantes, vencido: diasRestantes <= 0 };
}

/** Una reventa que dura y vende poco, para «Mantener» aunque el motor no la juzgue (producto nuevo, sin ventas recientes…). */
export type ReventaQueSeMantiene = { nombre: string; porQue: string; unidadesSemana: number; enCarta: boolean | null; seccion: string | null; gananciaMes: number | null; sedes: { sede: string; businessId: number; porMes: { month: string; completo: boolean; unidadesDia: number }[] }[] };

/** Lo que cuesta mantenerlo: el esfuerzo, más cada insumo perecible (y más si sacarlo elimina esa compra por completo). */
export const pesoDeMantener = (c: Pick<Candidato, "esfuerzo" | "compras">) =>
  c.esfuerzo + c.compras.length * 0.75 + c.compras.filter((x) => x.otros.length === 0).length * 0.75;

export type ResultadoCandidatos = {
  candidatos: Candidato[];
  /** Reventas de larga vida que venden poco y no están en «Sacar»: se quedan (ver lecturaDe). */
  reventaQueSeMantiene: ReventaQueSeMantiene[];
  /** Meses que se usaron para decidir. */
  meses: string[];
  /** Todos los productos evaluados, para la matriz de la carta (matriz-carta.ts). */
  matriz: ProductoMatriz[];
  /** Unidades por día de TODA la carta de cada sede, mes a mes (para ver si una caída es del producto o de la sede). */
  cartas: CartaSede[];
  semanas: number;
  /** % de las ventas analizadas que tienen costo (para decir cuánto se sabe de rentabilidad). */
  coberturaCosto: number;
  sinCosto: { nombre: string; ventaDia: number }[];
  archivados: (Archivado & { volvio: boolean; comparacion: ComparacionReemplazo | null })[];
  mantenidos: Decision[];
  /** Planes de acción de «Revisar en una sede» con su resultado hasta hoy. */
  planes: PlanConResultado[];
};

export type AccionPlan = "precio" | "vitrina" | "ofrecer" | "calidad" | "otra";

/** Plan de acción en la sede floja (pedido de Jahnn, 24-sep-2026). */
export type PlanSede = {
  id: number;
  clave: string;
  nombre: string;
  businessId: number;
  sede: string;
  accion: AccionPlan;
  detalle: string | null;
  /** Fecha de inicio (AAAA-MM-DD). */
  inicio: string;
  /** Venta por día del producto en esa sede cuando empezó el plan. */
  ventaDiaAntes: number | null;
  creadoPor: string | null;
};

export type PlanConResultado = PlanSede & {
  /** Días medidos desde el inicio (semanas guardadas que empiezan en o después del inicio). */
  diasMedidos: number;
  ventaDiaDespues: number | null;
  /** % de cambio contra antes (null si todavía no hay semanas medidas). */
  cambioPct: number | null;
  /** Ya pasaron las 4 semanas: el resultado es para decidir. */
  listo: boolean;
  /** Fecha en que el resultado queda listo (inicio + 28 días). */
  resultadoEl: string;
  /** Días desde el inicio (para la barra de avance). */
  diasTranscurridos: number;
};

/**
 * ¿Funcionó el plan? Compara la venta por día de las semanas guardadas desde
 * el inicio con la que tenía al empezar. Las semanas salen de las cargas del
 * sábado (ver semanas.ts); sin cargas nuevas, todavía no hay con qué medir.
 */
export function resultadoPlan(plan: PlanSede, semanas: { desde: string; hasta: string; ingresos: number }[], hoy: string): PlanConResultado {
  const medidas = semanas.filter((s) => s.desde >= plan.inicio);
  const dias = medidas.reduce((t, s) => t + Math.round((Date.parse(`${s.hasta}T12:00:00Z`) - Date.parse(`${s.desde}T12:00:00Z`)) / 86_400_000) + 1, 0);
  const ventaDiaDespues = dias > 0 ? r2(medidas.reduce((t, s) => t + s.ingresos, 0) / dias) : null;
  const cambioPct = ventaDiaDespues !== null && plan.ventaDiaAntes ? Math.round(((ventaDiaDespues - plan.ventaDiaAntes) / plan.ventaDiaAntes) * 100) : null;
  const fin = new Date(`${plan.inicio}T12:00:00Z`);
  fin.setUTCDate(fin.getUTCDate() + DIAS_PARA_DECIDIR);
  const resultadoEl = fin.toISOString().slice(0, 10);
  const diasTranscurridos = Math.max(0, Math.round((Date.parse(`${hoy}T12:00:00Z`) - Date.parse(`${plan.inicio}T12:00:00Z`)) / 86_400_000));
  return { ...plan, diasMedidos: dias, ventaDiaDespues, cambioPct, listo: hoy >= resultadoEl, resultadoEl, diasTranscurridos };
}

/** Decisión de Jahnn sobre un producto de "Sacar de carta". */
export type Decision = {
  clave: string;
  nombre: string;
  tipo: "programar" | "mantener";
  motivo: string | null;
  /** Programar: fecha de salida (AAAA-MM-DD). */
  fechaSalida: string | null;
  reemplazo: string | null;
  /** Mantener: hasta cuándo no se vuelve a evaluar (AAAA-MM-DD). */
  hasta: string | null;
  decididoPor: string | null;
};

export type ComparacionReemplazo = {
  reemplazo: string;
  /** Lo que vendía por día el producto al archivarlo (entre las sedes). */
  ventaDiaAntes: number | null;
  /** Lo que vende hoy por día el reemplazo (null = todavía no aparece en ventas). */
  ventaDiaReemplazo: number | null;
};

export type MotivoArchivo = "ya-no-se-vende" | "sacado-de-carta";

export type Archivado = {
  clave: string;
  nombre: string;
  motivo: MotivoArchivo;
  /** Fecha (AAAA-MM-DD) en que se archivó. */
  archivadoEl: string;
  archivadoPor: string | null;
  reemplazo?: string | null;
  ventaDiaAlArchivar?: number | null;
};

const MESES_VENTANA = 3;

/** Un producto nuevo tiene 3 meses de prueba antes de juzgarlo (regla de Jahnn, 5-oct-2026). */
export const DIAS_DE_PRUEBA = 90;
/** Para saber que un producto es NUEVO la sede ya debía tener al menos 2 meses de datos antes de que apareciera. */
const MESES_PREVIOS_MIN = 2;

export type PruebaProducto = {
  /** Día en que se estima que salió a la venta (el 15 del mes en que aparece: los reportes son mensuales). */
  inicio: string;
  /** Día de la prueba en que va (1 = el primero). */
  dia: number;
  de: number;
  /** Unidades por semana desde que salió, no promediadas con los días de antes (mín. 7 días). */
  unidadesSemana: number;
  /** «anotada» = Jahnn registró la fecha exacta; «estimada» = el 15 del primer mes con ventas. */
  origen: "anotada" | "estimada";
};

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/**
 * ¿Es un producto nuevo, todavía en prueba? Los reportes de rotación son mensuales: el día exacto
 * en que salió no se sabe, así que se estima el 15 del primer mes con ventas (el 1 si es el mes
 * en curso; error de ±15 días, a favor del producto). Solo cuenta como nuevo si la sede ya tenía datos de meses anteriores:
 * lo que aparece desde el primer mes cargado (abril) no se puede saber si es nuevo.
 */
export function pruebaDe(porMes: { month: string; unidades: number }[], hoy: string, finDatos: string, anotada: string | null = null): PruebaProducto | null {
  let inicio: string;
  let origen: PruebaProducto["origen"];
  let desdeMes: string;
  if (anotada) {
    // La fecha exacta que anotó Jahnn manda sobre la estimación, aunque el producto aparezca desde abril.
    inicio = anotada; origen = "anotada"; desdeMes = anotada.slice(0, 7);
  } else {
    // porMes solo trae meses válidos: la posición del primer mes con ventas = cuántos meses de datos había antes.
    const primer = porMes.findIndex((x) => x.unidades > 0);
    if (primer < MESES_PREVIOS_MIN) return null;
    // El mes en curso: salió dentro de lo que va del mes, no el 15 (que aún no llegó).
    inicio = porMes[primer].month === hoy.slice(0, 7) ? `${porMes[primer].month}-01` : `${porMes[primer].month}-15`;
    origen = "estimada"; desdeMes = porMes[primer].month;
  }
  const dia = diasEntre(inicio, hoy) + 1;
  if (dia > DIAS_DE_PRUEBA) return null;
  const unidades = porMes.filter((x) => x.month >= desdeMes).reduce((t, x) => t + x.unidades, 0);
  const observados = Math.max(7, diasEntre(inicio, finDatos) + 1);
  return { inicio, dia: Math.max(1, dia), de: DIAS_DE_PRUEBA, unidadesSemana: Math.round((unidades / observados) * 7 * 10) / 10, origen };
}
/** Un mes con menos días cargados que esto es «a medias»: no entra en la tendencia. */
export const DIAS_MES_COMPLETO = 25;
export const UMBRAL_CANDIDATO = 55;
export const UMBRAL_OBSERVAR = 35;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Posición de v entre los valores (0 = el menor, 1 = el mayor); los empates comparten posición. */
function percentil(v: number, valores: number[]): number {
  if (valores.length <= 1) return 1;
  const menores = valores.filter((x) => x < v).length;
  const iguales = valores.filter((x) => x === v).length;
  return (menores + (iguales - 1) / 2) / (valores.length - 1);
}

function mediana(valores: number[]): number {
  if (valores.length === 0) return 0;
  const o = [...valores].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

type Acum = {
  nombre: string;
  familia: Familia;
  porMes: Map<string, { ingresos: number; unidades: number }>;
  mejorNombreIngresos: number;
};

/** Complementos de otro plato: no compiten como producto propio. */
const ES_COMPLEMENTO = /^(huevos? |humita|porcion )/;

function evaluarSede(sede: SedeCandidatos, costos: CostoCarta[], vinculos: Map<string, string>, protegidos: Set<string>, hoy: string, lanzamientos: Map<string, string>) {
  const validos = sede.meses.filter((m) => !m.sospechoso && m.dias > 0 && m.carta.length > 0);
  const ventana = validos.slice(-MESES_VENTANA);
  // Hasta qué día llegan los datos de la sede (para medir el ritmo de un producto nuevo).
  const ultimoMes = validos[validos.length - 1];
  const finDatos = ultimoMes ? `${ultimoMes.month}-${String(Math.min(ultimoMes.dias, 31)).padStart(2, "0")}` : hoy;
  // Toda la carta de la sede, por mes: contra qué se compara la caída de un producto.
  const cartaSerie: PuntoDia[] = validos.map((m) => ({
    month: m.month, completo: m.dias >= DIAS_MES_COMPLETO, porDia: m.carta.reduce((t, c) => t + c.unidades, 0) / m.dias,
  }));
  const diasVentana = ventana.reduce((s, m) => s + m.dias, 0);

  // Una fila por producto; las variantes "PROMO MOSTRADOR" o con tilde se juntan.
  const productos = new Map<string, Acum>();
  for (const m of validos) {
    for (const p of m.carta) {
      const k = claveByte(p.nombre);
      if (!k) continue;
      const a = productos.get(k) ?? { nombre: p.nombre, familia: p.familia, porMes: new Map(), mejorNombreIngresos: 0 };
      const x = a.porMes.get(m.month) ?? { ingresos: 0, unidades: 0 };
      x.ingresos += p.ingresos; x.unidades += p.unidades;
      a.porMes.set(m.month, x);
      if (p.ingresos > a.mejorNombreIngresos) { a.nombre = p.nombre; a.familia = p.familia; a.mejorNombreIngresos = p.ingresos; }
      productos.set(k, a);
    }
  }

  const semanasPorClave = new Map<string, { desde: string; hasta: string; unidades: number; ingresos: number }[]>();
  for (const s of sede.semanas) {
    const suma = new Map<string, { unidades: number; ingresos: number }>();
    for (const p of s.productos) {
      const k = claveByte(p.nombre);
      const x = suma.get(k) ?? { unidades: 0, ingresos: 0 };
      x.unidades += p.unidades; x.ingresos += p.ingresos;
      suma.set(k, x);
    }
    for (const k of productos.keys()) {
      const x = suma.get(k) ?? { unidades: 0, ingresos: 0 };
      semanasPorClave.set(k, [...(semanasPorClave.get(k) ?? []), { desde: s.desde, hasta: s.hasta, ...x }]);
    }
  }

  const base = [...productos.entries()].map(([clave, a]) => {
    const porMes = validos.map((m) => {
      const x = a.porMes.get(m.month) ?? { ingresos: 0, unidades: 0 };
      return { month: m.month, dias: m.dias, completo: m.dias >= DIAS_MES_COMPLETO, ingresos: r2(x.ingresos), unidades: x.unidades, ventaDia: x.ingresos / m.dias, unidadesDia: x.unidades / m.dias };
    });
    const enVentana = porMes.slice(-ventana.length);
    const ingresos = enVentana.reduce((s, x) => s + x.ingresos, 0);
    const unidades = enVentana.reduce((s, x) => s + x.unidades, 0);
    const ventaDia = diasVentana > 0 ? ingresos / diasVentana : 0;
    const unidadesDia = diasVentana > 0 ? unidades / diasVentana : 0;
    const precio = unidades > 0 ? ingresos / unidades : null;
    const enlace = enlazarCosto(a.nombre, costos, vinculos, precio);
    const costo = enlace?.item.costo ?? null;
    const margenUnidad = precio !== null && costo !== null ? precio - costo : null;
    const ultimo = porMes[porMes.length - 1];
    const previos = porMes.slice(-3, -1);
    const promPrevio = previos.length > 0 ? previos.reduce((s, x) => s + x.ventaDia, 0) / previos.length : 0;
    const primerMes = porMes.findIndex((x) => x.unidades > 0);
    const anotada = lanzamientos.get(clave) ?? null;
    const prueba = pruebaDe(porMes, hoy, finDatos, anotada);
    const ultimosDos = porMes.slice(-2);
    const unidadesMesPrevio = previos.length > 0 ? previos.reduce((s, x) => s + x.unidadesDia, 0) / previos.length * 30 : 0;
    return {
      clave, a, porMes, ventaDia, unidadesDia, precio, costo, margenUnidad, prueba, anotada,
      gananciaDia: margenUnidad !== null ? unidadesDia * margenUnidad : null,
      variacion: previos.length > 0 && promPrevio > 0 && ultimo && unidadesMesPrevio >= 6 ? ((ultimo.ventaDia - promPrevio) / promPrevio) * 100 : null,
      mesesVendiendo: primerMes === -1 ? 0 : porMes.length - primerMes,
      dejoDeVender: ultimosDos.length === 2 && ultimosDos.every((x) => x.unidades === 0) && porMes.some((x) => x.unidades > 0),
      acompanamiento: protegidos.has(clave) || ES_COMPLEMENTO.test(palabras(a.nombre).join(" ") + " "),
      enlace: enlace?.como ?? null,
      carta: enlace?.item ?? null,
    };
  });

  // Las posiciones se miden contra la carta ACTIVA de la sede (lo que vendió algo en la ventana).
  const activos = base.filter((b) => b.ventaDia > 0);
  const ventas = activos.map((b) => b.ventaDia);
  const ganancias = activos.filter((b) => b.gananciaDia !== null).map((b) => b.gananciaDia!);
  // "Poco" es relativo a la carta Y lejos del producto típico: en una carta
  // pareja, el último no está mal por ser el último.
  const ventaTipica = mediana(ventas);
  const gananciaTipica = mediana(ganancias);

  const evaluados = new Map<string, ProductoEnSede & { familia: Familia; nombre: string; enlace: "manual" | "nombre" | null; carta: CostoCarta | null }>();
  for (const b of base) {
    const percentilVenta = b.ventaDia > 0 ? percentil(b.ventaDia, ventas) : 0;
    const percentilGanancia = b.gananciaDia !== null && b.ventaDia > 0 ? percentil(b.gananciaDia, ganancias) : null;
    const senales: Senal[] = [];
    let puntos = 0;
    if (percentilVenta <= 0.2 && b.ventaDia < ventaTipica * 0.5) { puntos += 35; senales.push("vende-poco"); }
    else if (percentilVenta <= 0.35 && b.ventaDia < ventaTipica) puntos += 20;
    if (b.margenUnidad !== null && b.margenUnidad <= 0) { puntos += 30; senales.push("pierde"); }
    else if (percentilGanancia !== null && percentilGanancia <= 0.2 && b.gananciaDia! < gananciaTipica * 0.5) { puntos += 25; senales.push("deja-poco"); }
    else if (percentilGanancia !== null && percentilGanancia <= 0.35 && b.gananciaDia! < gananciaTipica) puntos += 12;
    if (b.variacion !== null && b.variacion <= -40) { puntos += 25; senales.push("cayendo"); }
    else if (b.variacion !== null && b.variacion <= -20) { puntos += 15; senales.push("cayendo"); }
    const unidadesSemana = b.unidadesDia * 7;
    if (unidadesSemana < 3) { puntos += 15; senales.push("rota-lento"); } else if (unidadesSemana < 7) puntos += 8;
    puntos = Math.min(100, puntos);

    // Con fecha anotada manda ella (pasados los 90 días ya se juzga); sin ella, la estimación.
    const esNuevo = b.anotada ? b.prueba !== null : b.mesesVendiendo < 2 || b.prueba !== null;
    const estado: ProductoEnSede["estado"] =
      b.acompanamiento ? "acompanamiento"
      : b.dejoDeVender ? "dejo-de-venderse"
      : esNuevo ? "nuevo"
      : puntos >= UMBRAL_CANDIDATO ? "candidato"
      : puntos >= UMBRAL_OBSERVAR ? "observar" : "bien";

    evaluados.set(b.clave, {
      businessId: sede.businessId, sede: sede.sede, nombre: b.a.nombre, familia: b.a.familia, enlace: b.enlace, carta: b.carta,
      porMes: b.porMes.map((x) => ({ ...x, ventaDia: r2(x.ventaDia), unidadesDia: Math.round(x.unidadesDia * 100) / 100 })),
      tendencia: calcularTendencia(b.porMes.map((x) => ({ month: x.month, completo: x.completo, porDia: x.unidadesDia })), cartaSerie),
      prueba: b.prueba,
      unidadesDia: Math.round(b.unidadesDia * 1000) / 1000,
      porSemana: semanasPorClave.get(b.clave) ?? [],
      ventaDia: r2(b.ventaDia), unidadesSemana: Math.round(unidadesSemana * 10) / 10,
      precio: b.precio !== null ? r2(b.precio) : null, costo: b.costo !== null ? r2(b.costo) : null,
      margenUnidad: b.margenUnidad !== null ? r2(b.margenUnidad) : null,
      margenPct: b.margenUnidad !== null && b.precio ? Math.round((b.margenUnidad / b.precio) * 100) : null,
      gananciaDia: b.gananciaDia !== null ? r2(b.gananciaDia) : null,
      variacion: b.variacion !== null ? Math.round(b.variacion) : null,
      percentilVenta: Math.round(percentilVenta * 100) / 100,
      percentilGanancia: percentilGanancia !== null ? Math.round(percentilGanancia * 100) / 100 : null,
      puntos, senales, estado,
    });
  }
  return { evaluados, meses: validos.map((m) => m.month), ventana: ventana.map((m) => m.month), cartaSerie };
}

const soles = (n: number) => `S/${n.toFixed(2)}`;

function razonDe(sedes: ProductoEnSede[]): string {
  const partes: string[] = [];
  const en = (s: Senal) => sedes.filter((x) => x.senales.includes(s));
  const donde = (xs: ProductoEnSede[]) => (xs.length === sedes.length && sedes.length > 1 ? "en las dos sedes" : `en ${xs.map((x) => x.sede).join(" y ")}`);
  const poco = en("vende-poco");
  if (poco.length) partes.push(`está entre los que menos venden ${donde(poco)}`);
  const pierde = en("pierde");
  if (pierde.length) partes.push(`pierde plata en cada venta ${donde(pierde)}`);
  const deja = en("deja-poco");
  if (deja.length) {
    const g = deja.filter((x) => x.gananciaDia !== null).map((x) => `${x.sede} ${soles(x.gananciaDia!)}`);
    partes.push(`gana muy poco al día${g.length ? ` (${g.join(", ")})` : ""} aunque su margen por unidad sea bueno`);
  }
  const cae = en("cayendo");
  if (cae.length) partes.push(`viene cayendo ${cae.map((x) => `${x.sede} ${x.variacion}%`).join(", ")}`);
  const lento = en("rota-lento");
  if (lento.length) partes.push(`sale menos de 3 por semana ${donde(lento)}`);
  if (partes.length === 0) return "Sus números están por debajo del resto de la carta.";
  const t = partes.join("; ");
  return t.charAt(0).toUpperCase() + t.slice(1) + ".";
}

/**
 * Junta las sedes y decide. `sedes` son las cafeterías (Fonavi y Centro); un
 * producto que solo existe en una se decide con esa.
 */
export function armarCandidatos(
  sedes: SedeCandidatos[],
  costos: CostoCarta[],
  vinculos: Map<string, string>,
  /** Nombres marcados como acompañamiento en el sistema (products.es_acompanamiento). */
  acompanamientos: string[] = [],
  archivos: Archivado[] = [],
  decisiones: Decision[] = [],
  /** Hoy (AAAA-MM-DD, Lima): para saber si una salida ya venció o un "mantener" expiró. */
  hoy: string = new Date().toISOString().slice(0, 10),
  planes: PlanSede[] = [],
  /** Fecha exacta de lanzamiento anotada por Jahnn: clave del producto → AAAA-MM-DD. */
  lanzamientos: Map<string, string> = new Map(),
): ResultadoCandidatos {
  const protegidos = new Set(acompanamientos.map(claveByte));
  const porSede = sedes.map((s) => ({ sede: s, ...evaluarSede(s, costos, vinculos, protegidos, hoy, lanzamientos) }));
  const claves = new Set(porSede.flatMap((x) => [...x.evaluados.keys()]));

  // ¿Volvió a venderse después de archivarlo? Vendió algo en un mes posterior al del archivo.
  const archivo = new Map(archivos.map((a) => [a.clave, a]));
  const decisionPor = new Map(decisiones.map((d) => [d.clave, d]));
  const ventaDiaDe = (clave: string): number | null => {
    const xs = porSede.map((x) => x.evaluados.get(clave)).filter((x) => !!x);
    return xs.length > 0 ? r2(xs.reduce((s, x) => s + x!.ventaDia, 0)) : null;
  };
  const volvio = (clave: string): boolean => {
    const a = archivo.get(clave);
    if (!a) return false;
    const mesArchivo = a.archivadoEl.slice(0, 7);
    return porSede.some((x) => x.evaluados.get(clave)?.porMes.some((m) => m.month > mesArchivo && m.unidades > 0));
  };

  // Referencia de reemplazo: el que más gana por día en su familia (entre todas las sedes).
  const lideres = new Map<Familia, { nombre: string; gananciaDia: number | null; ventaDia: number; valor: number }>();
  for (const { evaluados } of porSede) {
    for (const e of evaluados.values()) {
      if (e.estado !== "bien") continue;
      const valor = e.gananciaDia ?? e.ventaDia * 0.5;
      const l = lideres.get(e.familia);
      if (!l || valor > l.valor) lideres.set(e.familia, { nombre: e.nombre, gananciaDia: e.gananciaDia, ventaDia: e.ventaDia, valor });
    }
  }

  const candidatos: Candidato[] = [];
  for (const clave of claves) {
    if (archivo.has(clave) && !volvio(clave)) continue;
    const decision = decisionPor.get(clave);
    if (decision?.tipo === "mantener" && decision.hasta && decision.hasta >= hoy) continue;
    const enSedes = porSede.map((x) => x.evaluados.get(clave)).filter((x): x is NonNullable<typeof x> => !!x && x.ventaDia + x.porMes.reduce((s, m) => s + m.ingresos, 0) > 0);
    if (enSedes.length === 0) continue;
    const estados = enSedes.map((x) => x.estado);
    if (estados.includes("acompanamiento")) continue;
    if (estados.includes("nuevo") && !estados.includes("candidato")) continue;
    const cand = enSedes.filter((x) => x.estado === "candidato");
    const obs = enSedes.filter((x) => x.estado === "observar");
    const bien = enSedes.filter((x) => x.estado === "bien");

    let veredicto: Veredicto | null = null;
    let cuando = "";
    let sedeRevisar: string | null = null;
    if (enSedes.every((x) => x.estado === "dejo-de-venderse")) {
      veredicto = "confirmar"; cuando = "Confirmar esta semana si ya salió de carta o si fue falta de stock";
    } else if (cand.length > 0 && cand.length === enSedes.filter((x) => x.estado !== "dejo-de-venderse").length) {
      veredicto = "sacar"; cuando = "En el próximo cambio de carta";
    } else if (cand.length > 0 && obs.length > 0) {
      veredicto = "preparar"; cuando = "Tener listo el reemplazo y decidir en 4 semanas";
    } else if (cand.length > 0 && bien.length > 0) {
      veredicto = "revisar"; sedeRevisar = cand.map((x) => x.sede).join(" y ");
      cuando = `Revisar en ${sedeRevisar} este mes: precio, vitrina y cómo se ofrece`;
    } else if (obs.length > 0 && bien.length === 0) {
      veredicto = "observar"; cuando = "Volver a mirar el próximo mes";
    }
    if (!veredicto) continue;
    // Jahnn ya decidió sacarlo (programó la salida desde otra lista): va a "Sacar de carta".
    if (decision?.tipo === "programar" && decision.fechaSalida && veredicto !== "confirmar" && veredicto !== "sacar") {
      veredicto = "sacar";
      cuando = "Decidiste sacarlo en el próximo cambio de carta";
    }

    const primero = enSedes[0];
    const puntos = Math.round(enSedes.reduce((s, x) => s + x.puntos, 0) / enSedes.length);
    const lider = lideres.get(primero.familia);
    candidatos.push({
      clave, nombre: primero.nombre, familia: primero.familia, veredicto, puntos, cuando,
      razon: veredicto === "confirmar" ? "No vendió nada en los dos últimos meses y antes sí." : razonDe(enSedes),
      sedeRevisar,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- se quitan los campos internos
      sedes: enSedes.map(({ nombre: _n, familia: _f, enlace: _e, carta: _c, ...x }) => x),
      referencia: lider && lider.nombre !== primero.nombre ? { nombre: lider.nombre, gananciaDia: lider.gananciaDia, ventaDia: lider.ventaDia } : null,
      costoEnlazado: enSedes.find((x) => x.enlace)?.enlace ?? null,
      ...esfuerzoDe(enSedes.find((x) => x.carta)?.carta ?? null),
      lectura: null,
      compras: [],
      enCarta: enSedes.find((x) => x.carta)?.carta?.enCarta ?? null,
      seccion: enSedes.find((x) => x.carta)?.carta?.seccion ?? null,
      volvioAVenderse: archivo.get(clave) ?? null,
      impactoMes: {
        venta: Math.round(enSedes.reduce((s, x) => s + x.ventaDia, 0) * 30),
        ganancia: enSedes.every((x) => x.gananciaDia !== null) ? Math.round(enSedes.reduce((s, x) => s + x.gananciaDia!, 0) * 30) : null,
      },
      comparacionSedes: compararSedes(enSedes),
      plan: veredicto === "sacar" && decision?.tipo === "programar" && decision.fechaSalida
        ? { fechaSalida: decision.fechaSalida, reemplazo: decision.reemplazo, vencida: decision.fechaSalida <= hoy }
        : null,
    });
  }

  for (const c of candidatos) {
    const carta = porSede.map((x) => x.evaluados.get(c.clave)?.carta).find((x) => !!x) ?? null;
    const usan = new Map<string, Set<string>>();
    for (const x of costos) if (x.enCarta !== false) for (const i of x.insumos ?? []) usan.set(i.nombre, (usan.get(i.nombre) ?? new Set()).add(x.nombre));
    const propios = new Set([c.nombre, ...(carta?.nombre ? [carta.nombre] : [])].map((n) => claveByte(n)));
    c.compras = (carta?.insumos ?? []).filter((i) => insumoPerecible(i.nombre)).map((i) => ({
      insumo: i.nombre, otros: [...(usan.get(i.nombre) ?? [])].filter((n) => !propios.has(claveByte(n))).slice(0, 6),
    }));
    c.lectura = lecturaDe({ nombre: c.nombre, veredicto: c.veredicto, origen: c.origen, exclusivos: c.exclusivos, insumos: carta?.insumos, enCarta: carta?.enCarta });
  }
  const orden: Record<Veredicto, number> = { sacar: 0, preparar: 1, revisar: 2, confirmar: 3, observar: 4 };
  // En «Sacar de carta», primero lo que más cuesta mantener (pedido de Jahnn, 8-oct-2026): lo que
  // se prepara en tienda con insumos propios antes que una reventa que se va sola con el stock.
  candidatos.sort((a, b) => orden[a.veredicto] - orden[b.veredicto]
    || (a.veredicto === "sacar" ? pesoDeMantener(b) - pesoDeMantener(a) : 0)
    || b.puntos - a.puntos);

  // Cuánto de lo analizado tiene costo.
  let total = 0, conCosto = 0;
  const sinCosto = new Map<string, number>();
  for (const { evaluados } of porSede) {
    for (const e of evaluados.values()) {
      total += e.ventaDia;
      if (e.costo !== null) conCosto += e.ventaDia; else sinCosto.set(e.nombre, (sinCosto.get(e.nombre) ?? 0) + e.ventaDia);
    }
  }
  const meses = [...new Set(porSede.flatMap((x) => x.ventana))].sort();
  // Todos los productos (menos acompañamientos) con lo que la matriz necesita.
  const porClave = new Map<string, ProductoMatriz>();
  for (const { evaluados } of porSede) {
    for (const [clave, e] of evaluados) {
      if (e.estado === "acompanamiento") continue;
      const m = porClave.get(clave) ?? { clave, nombre: e.nombre, familia: e.familia, lanzamiento: lanzamientos.get(clave) ?? null, sedes: [] };
      m.sedes.push({
        businessId: e.businessId, sede: e.sede, estado: e.estado, unidadesDia: e.unidadesDia, unidadesSemana: e.unidadesSemana,
        ventaDia: e.ventaDia, precio: e.precio, costo: e.costo, gananciaDia: e.gananciaDia, prueba: e.prueba,
        serie: e.porMes.map((x) => ({ month: x.month, completo: x.completo, porDia: x.unidadesDia, unidades: x.unidades, ingresos: x.ingresos })),
      });
      porClave.set(clave, m);
    }
  }
  // Lo que compras hecho, dura mucho y vende poco se ve en «Mantener» aunque el motor no lo juzgue: es producto nuevo en una
  // sede, o dejó de venderse en otra (las bolsitas de infusión, nov-2026). Poco = menos de 3 unidades por semana entre las sedes.
  const yaEnLista = new Set(candidatos.map((c) => c.clave));
  const reventaQueSeMantiene: ReventaQueSeMantiene[] = [];
  const porClaveCarta = new Map<string, { nombre: string; carta: CostoCarta | null; unidadesSemana: number; ganancia: number | null; sedes: ReventaQueSeMantiene["sedes"] }>();
  for (const { evaluados } of porSede) {
    for (const [clave, e] of evaluados) {
      if (e.estado === "acompanamiento" || yaEnLista.has(clave)) continue;
      const x = porClaveCarta.get(clave) ?? { nombre: e.nombre, carta: e.carta, unidadesSemana: 0, ganancia: 0, sedes: [] };
      x.sedes.push({ sede: e.sede, businessId: e.businessId, porMes: e.porMes.map((m) => ({ month: m.month, completo: m.completo, unidadesDia: m.unidadesDia })) });
      x.unidadesSemana += e.unidadesSemana;
      x.ganancia = x.ganancia !== null && e.gananciaDia !== null ? x.ganancia + e.gananciaDia * 30 : null;
      x.carta = x.carta ?? e.carta;
      porClaveCarta.set(clave, x);
    }
  }
  for (const [clave, x] of porClaveCarta) {
    if (x.unidadesSemana <= 0 || x.unidadesSemana >= 3 || archivo.has(clave)) continue;
    const e = esfuerzoDe(x.carta);
    if (e.origen !== "reventa") continue;
    const l = lecturaDe({ nombre: x.nombre, veredicto: "sacar", origen: e.origen, exclusivos: e.exclusivos, insumos: x.carta?.insumos, enCarta: x.carta?.enCarta });
    if (l?.tipo !== "mantener") continue;
    reventaQueSeMantiene.push({ nombre: x.nombre, porQue: l.porQue, unidadesSemana: Math.round(x.unidadesSemana * 10) / 10, enCarta: x.carta?.enCarta ?? null, seccion: x.carta?.seccion ?? null, gananciaMes: x.ganancia === null ? null : Math.round(x.ganancia), sedes: x.sedes });
  }
  reventaQueSeMantiene.sort((a, b) => a.unidadesSemana - b.unidadesSemana);
  return {
    candidatos,
    reventaQueSeMantiene,
    meses,
    matriz: [...porClave.values()],
    cartas: porSede.map((x) => ({ businessId: x.sede.businessId, sede: x.sede.sede, serie: x.cartaSerie })),
    semanas: Math.max(0, ...sedes.map((s) => s.semanas.length)),
    coberturaCosto: total > 0 ? Math.round((conCosto / total) * 100) : 0,
    sinCosto: [...sinCosto.entries()].map(([nombre, ventaDia]) => ({ nombre, ventaDia: r2(ventaDia) })).sort((a, b) => b.ventaDia - a.ventaDia),
    archivados: archivos.map((a) => ({
      ...a,
      volvio: volvio(a.clave),
      comparacion: a.reemplazo
        ? { reemplazo: a.reemplazo, ventaDiaAntes: a.ventaDiaAlArchivar ?? null, ventaDiaReemplazo: ventaDiaDe(claveByte(a.reemplazo)) }
        : null,
    })).sort((a, b) => b.archivadoEl.localeCompare(a.archivadoEl)),
    mantenidos: decisiones.filter((d) => d.tipo === "mantener" && d.hasta && d.hasta >= hoy).sort((a, b) => a.hasta!.localeCompare(b.hasta!)),
    planes: planes.map((p) => {
      const enSede = porSede.find((x) => x.sede.businessId === p.businessId)?.evaluados.get(p.clave);
      return resultadoPlan(p, enSede?.porSemana ?? [], hoy);
    }).sort((a, b) => a.resultadoEl.localeCompare(b.resultadoEl)),
  };
}
