/**
 * «Nueva carta» · MOTOR (puro). Pedido de Jahnn, 15-dic-2026: un cuadro para armar los precios de la próxima carta
 * y ver, antes de decidir, cuánto mueve el EBITDA de Fonavi y de Centro. Solo simula: no guarda ningún precio.
 *
 * No inventa cálculos nuevos:
 *   · Precio, costo de insumos y meta salen de La carta (lib/productos/carta-menu.ts → armarLinea).
 *   · La sugerencia de partida es el «Subir precio → X» de La carta (Fonavi + Centro juntas): una sola carta.
 *   · Ventas por semana de cada sede = la misma matriz de La carta (getMenusDeCartaPorSede).
 *   · Venta, % de costos y EBITDA de hoy de cada sede = el «EBITDA hoy» de las palancas (3 meses cerrados).
 *
 * Escenario de insumos (+5 / +10 / +20%, idea de la otra IA que Jahnn trajo): sube el costo de cada producto y el
 * renglón «Costos» de la sede en ese %. Sirve para probar si los precios nuevos aguantan un alza de costos.
 * Escenario de caída: lo que se deja de vender SOLO en los productos que suben (el precio no se mide todavía).
 */

import type { ClaveVeredicto } from "./carta-menu";
import { FACTOR_PASO_MAXIMO, TOPE_SUBIR, precioRedondo, riesgoDe } from "./subida-precios";

export type ProductoNuevaCarta = {
  ref: string;
  nombre: string;
  seccion: string;
  titulo: string;
  precio: number;
  /** Costo de insumos por unidad (null = sin receta). En la torta porcionada, lo que paga la cafetería. */
  costo: number | null;
  /** La meta de su clase en % (30 cafetería, 22 Atelier, 55 torta de Atelier porcionada). */
  metaPct: number;
  /** Unidades por semana en cada sede (businessId → unidades). */
  unidades: Record<number, number>;
  /** El «Subir precio → X» de La carta, o null. */
  sugerido: number | null;
  /** El veredicto único de La carta (para la subida por niveles). */
  veredicto?: ClaveVeredicto;
};

export type PartidaSede = {
  businessId: number;
  sede: string;
  /** Venta promedio al mes (S/). */
  ventas: number;
  /** Costos ÷ venta, en %. */
  costosPct: number;
  ebitdaPct: number;
  metaPct: number | null;
  metaMes: string | null;
};

export type Escenario = { insumosPct: number; caidaPct: number };

export type FilaNuevaCarta = ProductoNuevaCarta & {
  nuevo: number;
  cambia: boolean;
  subidaPct: number;
  /** Insumos ÷ precio de hoy, sin escenario (%). */
  fcHoy: number | null;
  /** Insumos con el escenario ÷ precio nuevo (%). */
  fcNuevo: number | null;
  /** % de ventas que puede perder y dejar la misma plata (con el costo del escenario). */
  quiebrePct: number | null;
  /** Margen bruto por unidad (precio − insumos), hoy y con el precio nuevo + el escenario de insumos (S/). */
  margenHoy: number | null;
  margenNuevo: number | null;
  /** Plata extra al mes por sede (businessId → S/), con la caída del escenario. */
  extraMes: Record<number, number>;
};

export type ResumenNuevaCarta = {
  businessId: number;
  sede: string;
  cambian: number;
  /** Lo que la subida agrega al EBITDA en S/ al mes (con la caída del escenario). */
  extraMes: number;
  ventaHoy: number;
  ventaNueva: number;
  /** Cuánto sube, en promedio, lo que paga el cliente: extra en venta ÷ venta de la sede (%). */
  subidaPromedioPct: number;
  /** Lo que los costos del escenario le quitan al mes (S/). */
  costoEscenarioMes: number;
  /** Subida promedio de precios que haría falta solo para no perder margen con el escenario (%). */
  subidaParaCubrirPct: number;
  ebitdaHoy: number;
  /** Con el escenario de costos y sin tocar precios. */
  ebitdaSinSubir: number;
  /** Con el escenario de costos y la nueva carta. */
  ebitdaNuevo: number;
  metaPct: number | null;
  metaMes: string | null;
  /** Insumos de lo vendido ÷ venta de la carta, hoy y con la nueva carta + escenario (%). */
  fcVendidoHoy: number | null;
  fcVendidoNuevo: number | null;
};

/** Semanas → mes, como el resto de La carta. */
export const SEMANAS_MES = 30 / 7;
export const ESCENARIOS_INSUMOS = [0, 5, 10, 20] as const;
export const ESCENARIOS_CAIDA_NC = [0, 5, 10] as const;

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** El precio con que arranca un producto: el elegido por Jahnn (si es válido) o el de hoy. */
export function precioElegido(p: Pick<ProductoNuevaCarta, "ref" | "precio">, precios: Record<string, number>): number {
  const v = precios[p.ref];
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : p.precio;
}

/** Los precios de partida: la sugerencia de La carta en los «Subir precio»; lo demás queda como hoy. */
export function preciosSugeridos(productos: ProductoNuevaCarta[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of productos) if (p.sugerido !== null && p.sugerido > p.precio) out[p.ref] = p.sugerido;
  return out;
}

/**
 * SUBIDA POR NIVELES (pedido de Jahnn, 16-dic-2026, para la reunión con las socias que quieren subir toda la carta
 * por el Niño y el sueldo mínimo de S/ 1,300). Una subida general, pero no pareja:
 *   1. «Subir precio» de La carta → su sugerencia (8–10%, o 5% si es fácil de comparar).
 *   2. Lo que se vende bien y está en meta («cuidar», «mantener», «acompaña») → un paso de carta
 *      (S/ 0.50 bajo S/ 10, S/ 1 desde S/ 10; un precio .9 sigue en .9). Si ese paso pasa el doble del tope
 *      medio (una galleta de S/ 2.50), no sube.
 *   3. Anclas: lo fácil de comparar con otro local (agua, americano, jugo…) → no sube.
 *   4. Lo que se arregla con receta, se vende poco o es nuevo («revisar receta», «sacar», «impulsar», «prueba»…) → no sube.
 */
export type NivelSubida = "sugerido" | "paso" | "ancla" | "receta" | "no-sube";

export const TEXTO_NIVEL: Record<NivelSubida, string> = {
  sugerido: "Subir precio: la sugerencia de La carta",
  paso: "Se vende bien y está en meta: un paso de carta",
  ancla: "Ancla: el cliente lo compara con otros locales, no sube",
  receta: "Sus insumos pasan la meta y se vende poco: se arregla con la receta, no con el precio",
  "no-sube": "Se vende poco o es nuevo: no sube en esta ronda",
};

const PASO_NIVELES: ClaveVeredicto[] = ["cuidar", "mantener", "acompana"];

export function nivelDe(p: Pick<ProductoNuevaCarta, "nombre" | "precio" | "sugerido" | "veredicto">): NivelSubida {
  if (p.sugerido !== null && p.sugerido > p.precio) return "sugerido";
  if (p.veredicto === "costo") return "receta";
  if (!p.veredicto || !PASO_NIVELES.includes(p.veredicto)) return "no-sube";
  if (riesgoDe(p.nombre) === "alto") return "ancla";
  const paso = precioRedondo(p.precio, 0);
  return (paso - p.precio) / p.precio > TOPE_SUBIR.medio * FACTOR_PASO_MAXIMO ? "no-sube" : "paso";
}

/** Los precios de la subida por niveles. Lo que no sube queda como hoy. */
export function preciosPorNiveles(productos: ProductoNuevaCarta[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of productos) {
    const n = nivelDe(p);
    if (n === "sugerido") out[p.ref] = p.sugerido!;
    else if (n === "paso") out[p.ref] = precioRedondo(p.precio, 0);
  }
  return out;
}

/**
 * QUÉ SALE DE LA CARTA (pedido de Jahnn, 16-dic-2026: «no solo qué subir, también qué sacar»). La sugerencia
 * sale del mismo veredicto de La carta, con las ventas de Fonavi + Centro juntas:
 *   · «sale»:   el veredicto es «Reemplazar o sacar» (se vende poco y deja poco); o casi no se vende (menos de
 *               medio por semana) y no es un adicional; o pasa la meta de insumos y se vende menos de 2 por semana.
 *   · «ultima»: se vende menos de 2 por semana pero deja buen margen («Impulsar»): 4 semanas para levantarlo o sale.
 *   · «byte»:   aparece en la carta pero Byte no le muestra ninguna venta: casi siempre es el nombre sin enlazar.
 * Lo que está «En prueba» o es de temporada no se toca. Jahnn decide producto por producto; esto solo sugiere.
 */
export type SugerenciaSalida = "sale" | "ultima" | "byte";
export const POCO_POR_SEMANA = 2;
export const CASI_NADA_POR_SEMANA = 0.5;

export const TEXTO_SALIDA: Record<SugerenciaSalida, { corto: string; largo: string }> = {
  sale: { corto: "sugerido: sale", largo: "Se vende poco y deja poco frente al resto de la carta (o casi no se vende): la sugerencia es sacarlo." },
  ultima: { corto: "4 semanas o sale", largo: "Se vende menos de 2 por semana pero deja buen margen: 4 semanas para impulsarlo; si no sube, sale." },
  byte: { corto: "ver en Byte", largo: "Byte no le muestra ventas: revisa que su nombre esté enlazado antes de decidir." },
};

const esAdicional = (p: Pick<ProductoNuevaCarta, "seccion" | "titulo">) => /adicional/i.test(`${p.seccion} ${p.titulo}`);
export const unidadesJuntas = (p: Pick<ProductoNuevaCarta, "unidades">) => Object.values(p.unidades).reduce((a, b) => a + b, 0);

export function sugerenciaSalida(p: Pick<ProductoNuevaCarta, "seccion" | "titulo" | "unidades" | "veredicto">): SugerenciaSalida | null {
  if (esAdicional(p) || !p.veredicto) return null;
  const u = unidadesJuntas(p);
  if (p.veredicto === "sacar") return "sale";
  if (p.veredicto === "sin-ventas") return u <= 0 ? "byte" : "sale";
  if (u > 0 && u < CASI_NADA_POR_SEMANA && (p.veredicto === "impulsar" || p.veredicto === "costo")) return "sale";
  if (p.veredicto === "costo" && u > 0 && u < POCO_POR_SEMANA) return "sale";
  if (p.veredicto === "impulsar" && u < POCO_POR_SEMANA) return "ultima";
  return null;
}

/** Los productos que salen según la sugerencia. */
export function salidasSugeridas(productos: ProductoNuevaCarta[]): string[] {
  return productos.filter((p) => sugerenciaSalida(p) === "sale").map((p) => p.ref);
}

export type ResumenSalida = { productos: number; porSede: Record<number, { venta: number; margen: number; unidades: number }> };

/** Lo que vendían y dejaban (precio − insumos de hoy) al mes los productos que salen, por sede. */
export function resumenSalida(productos: ProductoNuevaCarta[], salen: Set<string>): ResumenSalida {
  const porSede: ResumenSalida["porSede"] = {};
  let n = 0;
  for (const p of productos) {
    if (!salen.has(p.ref)) continue;
    n++;
    for (const [id, u] of Object.entries(p.unidades)) {
      const um = u * SEMANAS_MES;
      const s = (porSede[Number(id)] ??= { venta: 0, margen: 0, unidades: 0 });
      s.venta = r2(s.venta + um * p.precio);
      s.margen = r2(s.margen + um * (p.precio - (p.costo ?? 0)));
      s.unidades = r2(s.unidades + um);
    }
  }
  return { productos: n, porSede };
}

export function filaNuevaCarta(p: ProductoNuevaCarta, precios: Record<string, number>, esc: Escenario): FilaNuevaCarta {
  const nuevo = precioElegido(p, precios);
  const cambia = Math.abs(nuevo - p.precio) > 1e-9;
  const k = p.costo !== null ? p.costo * (1 + esc.insumosPct / 100) : null;
  const c = cambia ? esc.caidaPct / 100 : 0;
  const extraMes: Record<number, number> = {};
  for (const [id, u] of Object.entries(p.unidades)) {
    const um = u * SEMANAS_MES;
    // Lo que entra de más en las que se siguen vendiendo, menos lo que dejaban las que se pierden.
    extraMes[Number(id)] = cambia ? r2(um * (1 - c) * (nuevo - p.precio) - um * c * (p.precio - (k ?? 0))) : 0;
  }
  return {
    ...p, nuevo, cambia,
    subidaPct: r1(((nuevo - p.precio) / p.precio) * 100),
    fcHoy: p.costo !== null ? r1((p.costo / p.precio) * 100) : null,
    fcNuevo: k !== null ? r1((k / nuevo) * 100) : null,
    margenHoy: p.costo !== null ? r2(p.precio - p.costo) : null,
    margenNuevo: k !== null ? r2(nuevo - k) : null,
    quiebrePct: cambia && k !== null && nuevo > k ? r1(((nuevo - p.precio) / (nuevo - k)) * 100) : null,
    extraMes,
  };
}

export function resumenSede(filas: FilaNuevaCarta[], s: PartidaSede, esc: Escenario): ResumenNuevaCarta {
  const id = s.businessId;
  let extra = 0, ventaExtra = 0, cambian = 0;
  let ventaHoy = 0, costoHoy = 0, ventaNueva = 0, costoNuevo = 0;
  for (const f of filas) {
    const u = f.unidades[id] ?? 0;
    if (u <= 0) continue;
    const um = u * SEMANAS_MES;
    if (f.cambia) {
      cambian++;
      extra += f.extraMes[id] ?? 0;
      const c = esc.caidaPct / 100;
      ventaExtra += um * (1 - c) * f.nuevo - um * f.precio;
    }
    if (f.costo !== null) {
      const umN = f.cambia ? um * (1 - esc.caidaPct / 100) : um;
      ventaHoy += um * f.precio; costoHoy += um * f.costo;
      ventaNueva += umN * f.nuevo; costoNuevo += umN * f.costo * (1 + esc.insumosPct / 100);
    }
  }
  const ebitdaHoySoles = (s.ebitdaPct / 100) * s.ventas;
  const costoEscenarioMes = (esc.insumosPct / 100) * (s.costosPct / 100) * s.ventas;
  const ventaSede = s.ventas + ventaExtra;
  return {
    businessId: id, sede: s.sede, cambian,
    extraMes: Math.round(extra),
    ventaHoy: Math.round(s.ventas), ventaNueva: Math.round(ventaSede),
    subidaPromedioPct: s.ventas > 0 ? r1((ventaExtra / s.ventas) * 100) : 0,
    costoEscenarioMes: Math.round(costoEscenarioMes),
    subidaParaCubrirPct: r1((esc.insumosPct / 100) * s.costosPct),
    ebitdaHoy: r1(s.ebitdaPct),
    ebitdaSinSubir: s.ventas > 0 ? r1(((ebitdaHoySoles - costoEscenarioMes) / s.ventas) * 100) : 0,
    ebitdaNuevo: ventaSede > 0 ? r1(((ebitdaHoySoles - costoEscenarioMes + extra) / ventaSede) * 100) : 0,
    metaPct: s.metaPct, metaMes: s.metaMes,
    fcVendidoHoy: ventaHoy > 0 ? r1((costoHoy / ventaHoy) * 100) : null,
    fcVendidoNuevo: ventaNueva > 0 ? r1((costoNuevo / ventaNueva) * 100) : null,
  };
}

export function calcularNuevaCarta(productos: ProductoNuevaCarta[], precios: Record<string, number>, partidas: PartidaSede[], esc: Escenario) {
  const filas = productos.map((p) => filaNuevaCarta(p, precios, esc));
  return { filas, sedes: partidas.map((s) => resumenSede(filas, s, esc)) };
}

/** Lo que Jahnn escribe: «17», «12,5», «19.9». null si no es un precio. */
export function leerPrecio(texto: string): number | null {
  // Acepta «S/ 29» o «s/29»: quita el símbolo de soles y los espacios.
  const n = Number(texto.replace(/s\/\s*/i, "").trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 10_000 ? r2(n) : null;
}

/**
 * SUBIDA POR CATEGORÍA (pedido de Jahnn, 16-dic-2026: «un botón que suba todos los precios por categoría un %;
 * panes 1%, postres 3 o 5%»). Un % parejo no cabe en la carta (S/ 5.00 +1% = 5.05: o queda en 5.00 o va a 5.50,
 * +10%). Por eso la meta es el PROMEDIO de la categoría: el sistema elige qué productos suben un paso de carta hasta
 * que la subida promedio (pesada por lo que se vende en Fonavi + Centro) llegue a la meta.
 *   · Categoría = la sección de la carta (Postres, Sánguches, Café caliente…), como la ve el cliente. Las familias por
 *     nombre de Grupo → Productos no sirven aquí: en la carta un jugo se llama «Fresa» y caía en «Otros».
 *     Los adicionales no entran: no son un producto que se pida solo.
 *   · Sugerencia = lo que cubre el alza de insumos del escenario sin perder soles (alza × insumos de la categoría),
 *     más lo que falta para volver a la meta de insumos si la categoría ya la pasa. Tope 8%.
 *   · Pueden subir: lo que se vende bien («Subir precio», «cuidar», «mantener», «acompaña»), menos los pasos demasiado
 *     grandes. Primero los que más pasan su meta de insumos; a igual, el que más se vende. Las ANCLAS (pan, agua,
 *     americano…) van al final: suben solo si con el resto no se llega.
 */
export type CategoriaCarta = {
  categoria: string;
  productos: number;
  /** Venta al mes de la categoría en Fonavi + Centro, a precio de hoy (S/). */
  ventaMes: number;
  /** % de la venta de la carta. */
  pesoPct: number;
  /** Insumos de lo vendido ÷ venta (%), hoy. null sin recetas. */
  insumosPct: number | null;
  /** Meta de insumos de la categoría (promedio pesado por venta). */
  metaPct: number | null;
  /** % sugerido para la categoría. */
  sugeridoPct: number;
  /** Cuántos productos pueden subir. */
  elegibles: number;
};

export const TOPE_CATEGORIA = TOPE_SUBIR.medio * 100;
const NIVELES_CATEGORIA: ClaveVeredicto[] = ["subir", "cuidar", "mantener", "acompana"];
const venderMes = (p: Pick<ProductoNuevaCarta, "unidades">) => unidadesJuntas(p) * SEMANAS_MES;
const redondearMedio = (n: number) => Math.round(n * 2) / 2;

/** Agrupa por sección de la carta, en el orden de la carta, sin los adicionales (sin Map.groupBy: el Node del CI no lo tiene). */
function porCategoria(productos: ProductoNuevaCarta[]): Map<string, ProductoNuevaCarta[]> {
  const m = new Map<string, ProductoNuevaCarta[]>();
  for (const p of productos) {
    if (esAdicional(p)) continue;
    const l = m.get(p.titulo);
    if (l) l.push(p); else m.set(p.titulo, [p]);
  }
  return m;
}

/** El precio al que sube un producto de la categoría, o null si no puede subir en esta ronda. */
export function pasoCategoria(p: Pick<ProductoNuevaCarta, "nombre" | "precio" | "sugerido" | "veredicto" | "unidades">): number | null {
  if (venderMes(p) <= 0 || !p.veredicto || !NIVELES_CATEGORIA.includes(p.veredicto)) return null;
  if (p.sugerido !== null && p.sugerido > p.precio) return p.sugerido;
  const paso = precioRedondo(p.precio, 0);
  return (paso - p.precio) / p.precio > TOPE_SUBIR.medio * FACTOR_PASO_MAXIMO ? null : paso;
}

export function categoriasCarta(productos: ProductoNuevaCarta[], insumosEscenarioPct: number): CategoriaCarta[] {
  const grupos = porCategoria(productos);
  const total = [...grupos.values()].flat().reduce((a, p) => a + venderMes(p) * p.precio, 0);
  const out: CategoriaCarta[] = [];
  for (const [categoria, ps] of grupos) {
    let venta = 0, ventaConCosto = 0, costo = 0, meta = 0;
    for (const p of ps) {
      const v = venderMes(p) * p.precio;
      venta += v;
      if (p.costo !== null) { ventaConCosto += v; costo += venderMes(p) * p.costo; meta += v * p.metaPct; }
    }
    const fc = ventaConCosto > 0 ? (costo / ventaConCosto) * 100 : null;
    const m = ventaConCosto > 0 ? meta / ventaConCosto : null;
    let sug = 0;
    if (fc !== null && m !== null) {
      const cubrir = (insumosEscenarioPct * fc) / 100;
      const fcEsc = fc * (1 + insumosEscenarioPct / 100);
      const brecha = fcEsc > m ? (fcEsc / m - 1) * 100 - cubrir : 0;
      sug = Math.min(TOPE_CATEGORIA, Math.max(0, cubrir + Math.max(0, brecha)));
    }
    out.push({
      categoria, productos: ps.length, ventaMes: Math.round(venta),
      pesoPct: total > 0 ? r1((venta / total) * 100) : 0,
      insumosPct: fc !== null ? r1(fc) : null, metaPct: m !== null ? r1(m) : null,
      sugeridoPct: redondearMedio(sug),
      elegibles: ps.filter((p) => pasoCategoria(p) !== null).length,
    });
  }
  return out;
}

export type ResultadoCategoria = { categoria: string; metaPct: number; logradoPct: number; suben: number };

/**
 * Los precios para llegar a la meta de cada categoría. Recorre los elegibles (anclas al final; peor % de insumos
 * contra su meta primero) y sube uno si deja la categoría más cerca de su meta. Sin meta o con 0%, no sube.
 */
export function preciosPorCategoria(productos: ProductoNuevaCarta[], metas: Record<string, number>): { precios: Record<string, number>; resultado: ResultadoCategoria[] } {
  const precios: Record<string, number> = {};
  const resultado: ResultadoCategoria[] = [];
  for (const [categoria, ps] of porCategoria(productos)) {
    const meta = Math.max(0, metas[categoria] ?? 0);
    const venta = ps.reduce((a, p) => a + venderMes(p) * p.precio, 0);
    let extra = 0, suben = 0;
    if (meta > 0 && venta > 0) {
      const objetivo = (meta / 100) * venta;
      const ancla = (p: ProductoNuevaCarta) => (riesgoDe(p.nombre) === "alto" ? 1 : 0);
      const presion = (p: ProductoNuevaCarta) => (p.costo !== null ? p.costo / p.precio / (p.metaPct / 100) : 0);
      const orden = ps
        .map((p) => ({ p, nuevo: pasoCategoria(p) }))
        .filter((x): x is { p: ProductoNuevaCarta; nuevo: number } => x.nuevo !== null)
        .sort((a, b) => ancla(a.p) - ancla(b.p) || presion(b.p) - presion(a.p) || venderMes(b.p) - venderMes(a.p));
      for (const { p, nuevo } of orden) {
        const suma = venderMes(p) * (nuevo - p.precio);
        if (Math.abs(extra + suma - objetivo) < Math.abs(extra - objetivo)) {
          extra += suma; suben++; precios[p.ref] = nuevo;
        }
      }
    }
    resultado.push({ categoria, metaPct: meta, logradoPct: venta > 0 ? r1((extra / venta) * 100) : 0, suben });
  }
  return { precios, resultado };
}
