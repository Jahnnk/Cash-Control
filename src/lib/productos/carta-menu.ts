/**
 * «La carta» · MOTOR (puro). Pedido de Jahnn, 10-dic-2026: emular la carta impresa de las cafeterías (lo que ve el
 * cliente) y usarla como resumen visual de la ingeniería de menú: qué cuidar, qué subir, qué impulsar y qué sacar.
 *
 * No inventa cálculos: junta dos cosas que ya existen.
 *   · El costo de INSUMOS frente a la META ÚNICA (lib/precios-sugeridos.ts: 30% lo que se prepara en la cafetería,
 *     22% lo que hace Atelier) y el precio que pide esa meta (cartaPorMeta).
 *   · El lugar del producto en la matriz de la carta (lib/productos/matriz-carta.ts: estrella / vaca /
 *     interrogante / perro, Fonavi + Centro juntas, desde abril).
 * Con eso da UN SOLO VEREDICTO por producto (regla del PIC: las metodologías no hablan cada una por su lado).
 */

import { cartaPorMeta, frenteMeta, HOLGURA_META_PTS, METAS, metaCostoCarta, precioPorFoodCost, type FrenteMeta } from "@/lib/precios-sugeridos";
import type { Cuadrante } from "./matriz-carta";
import { FACTOR_PASO_MAXIMO, TOPE_SUBIR, precioRedondo, riesgoDe } from "./subida-precios";

/** Orden de la carta impresa (Carta Yayi's Grupo, nov-2026). Lo que no está aquí va después, por nombre. */
export const ORDEN_CARTA = [
  "Desayunos", "Desayunos · Extras", "Postres", "Bollería", "Cookies", "Empanadas", "Extras", "Sánguches", "Hamburguesas",
  "Café Caliente", "Café Fríos", "Chocolates", "Jugos Naturales", "Infusiones", "Batidos con leche", "Batidos · Adicionales",
  "Matchas", "Otras bebidas", "Milkshakes", "Cocteles",
] as const;

/** Nombre de la sección tal como sale impreso (el sistema guarda «Café Fríos»). */
const TITULO_IMPRESO: Record<string, string> = { "Café Fríos": "Cafés Fríos", "Desayunos · Extras": "Extras de desayuno", "Batidos · Adicionales": "Adicionales (bebidas)" };
export const tituloSeccion = (s: string) => TITULO_IMPRESO[s] ?? s;

/** Lo que la matriz sabe del producto (getMenuDeCarta). Sin esto, el veredicto se apoya solo en el costo. */
export type MenuCarta = {
  situacion: "ubicado" | "prueba" | "sin-costo" | "fuera";
  cuadrante: Cuadrante | null;
  unidadesSemana: number;
  gananciaMes: number | null;
  ventaMes: number | null;
  tendencia: string | null;
};

export type ProductoEnCarta = {
  ref: string;
  nombre: string;
  seccion: string | null;
  origen: string | null;
  enCarta: boolean | null;
  precio: number | null;
  /** Costo de insumos (en lo de Atelier, lo que le cuesta a Atelier). */
  costoInsumos: number | null;
  /** Retirado en Productos (todos sus nombres de Byte archivados). */
  retirado: boolean;
  /** Byte lo vendió en los últimos 3 meses (aunque la matriz no lo juzgue: acompañamientos). */
  vendido: boolean;
  /** Parte del costo que viene de productos de Atelier a precio interno (0–1): torta entera que la cafetería porciona. */
  parteAtelier: number;
  /** De temporada (11-dic-2026): sus meses (1–12) y si hoy está fuera de ellos (no se juzga). */
  temporada?: number[] | null;
  fueraDeTemporada?: boolean;
};

export type ClaveVeredicto = "temporada" | "subir" | "sacar" | "impulsar" | "cuidar" | "mantener" | "costo" | "prueba" | "acompana" | "sin-ventas" | "sin-receta" | "esperando";

export const VEREDICTOS: Record<ClaveVeredicto, { texto: string; tono: "verde" | "rojo" | "ambar" | "azul" | "gris" | "violeta"; ayuda: string }> = {
  subir: { texto: "Subir precio", tono: "ambar", ayuda: "Se vende bien, pero sus insumos pasan la meta. El cliente ya lo pide: aguanta una subida." },
  costo: { texto: "Revisar receta", tono: "ambar", ayuda: "Sus insumos pasan la meta y se vende poco: subirle el precio lo frena más. Mira la receta o la porción." },
  sacar: { texto: "Reemplazar o sacar", tono: "rojo", ayuda: "Se vende poco y deja poco por venta. Ocupa lugar en la carta, en la vitrina y en las compras." },
  impulsar: { texto: "Impulsar", tono: "azul", ayuda: "Deja buena plata por venta, pero se vende poco. Ofrécelo, ponlo a la vista o mejora su foto." },
  cuidar: { texto: "Cuidar", tono: "verde", ayuda: "Se vende mucho y deja buena plata. No lo toques: cuida la calidad y que nunca falte." },
  mantener: { texto: "Mantener", tono: "verde", ayuda: "Se vende mucho y sus insumos están en la meta. Deja poco por venta porque es barato: vale por el volumen." },
  acompana: { texto: "No se juzga", tono: "gris", ayuda: "Se vende, pero la matriz no lo juzga: es un acompañamiento (huevos, humita, adicionales) o es muy nuevo (de temporada). Su % de costo sí vale." },
  prueba: { texto: "En prueba", tono: "violeta", ayuda: "Es nuevo (menos de 3 meses): todavía no se juzga." },
  temporada: { texto: "Fuera de temporada", tono: "gris", ayuda: "Se vende solo en sus meses. Fuera de ellos no se juzga: no es «sin ventas» ni «sacar»." },
  "sin-ventas": { texto: "Sin ventas", tono: "rojo", ayuda: "Está en la carta pero no se vendió en los meses analizados. ¿Se sigue ofreciendo?" },
  "sin-receta": { texto: "Falta receta", tono: "gris", ayuda: "No tiene costo: crea o completa su receta en Recetas y costos." },
  esperando: { texto: "…", tono: "gris", ayuda: "Leyendo las ventas." },
};

/** Orden de los veredictos al resumir: primero lo que pide acción. */
export const ORDEN_VEREDICTOS: ClaveVeredicto[] = ["subir", "sacar", "costo", "impulsar", "sin-ventas", "sin-receta", "prueba", "acompana", "cuidar", "mantener"];

export type LineaCarta = ProductoEnCarta & {
  deAtelier: boolean;
  /** Lo arma la cafetería, pero más de la mitad de su costo es un producto de Atelier a precio interno: meta 55%. */
  viaInterno: boolean;
  /** Costo de insumos ÷ precio × 100 (null = sin costo o sin precio). */
  costoPct: number | null;
  metaPct: number;
  frente: FrenteMeta | null;
  /** Precio que pide la meta, solo si es mayor que el de hoy. */
  precioMeta: number | null;
  /**
   * El precio para ESTA ronda (solo en «Subir precio»): el de la meta, pero sin pasar el tope de «¿Qué precios
   * subir?» (+10% lo propio de Yayi's, +8% el resto, +5% lo fácil de comparar) y redondeado como la carta.
   * null = el paso más chico ya es demasiado (una cookie de S/ 2): mejor en la siguiente carta.
   */
  precioSugerido: number | null;
  menu: MenuCarta | null;
  veredicto: ClaveVeredicto;
  /** Si se sube al precio sugerido y se vende igual: S/ más al mes (solo en «Subir precio»). */
  extraMes: number | null;
};

export type SeccionCarta = { seccion: string; titulo: string; lineas: LineaCarta[] };

export type ResumenCarta = {
  productos: number;
  /** Costo de insumos ÷ venta, ponderado por lo vendido (null sin ventas con costo). */
  costoPctVendido: number | null;
  porVeredicto: Record<ClaveVeredicto, number>;
  /** Suma de extraMes de los «Subir precio» (precio de esta ronda, si se vende igual). */
  extraMes: number;
  gananciaMes: number;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
export const esDeAtelier = (p: Pick<ProductoEnCarta, "ref" | "origen">) => p.ref.startsWith("AT-") || p.origen === "Atelier";

/** El veredicto único. `menu` = undefined mientras la matriz no llega (tarda ~7 s). */
export function veredictoDe(frente: FrenteMeta | null, menu: MenuCarta | null | undefined, vendido = false): ClaveVeredicto {
  if (frente === null) return "sin-receta";
  if (menu === undefined) return "esperando";
  // Byte lo vende pero la matriz no lo juzga (acompañamiento o muy nuevo): no es «sin ventas».
  if (menu === null) return vendido ? "acompana" : "sin-ventas";
  if (menu.situacion === "fuera") return "sin-ventas";
  if (menu.situacion === "prueba") return "prueba";
  // Se vende pero la matriz no lo pudo ubicar (sin costo en su enlace de Byte): se juzga solo por el costo.
  if (menu.situacion === "sin-costo" || !menu.cuadrante) return frente === "pasa" ? "costo" : "mantener";
  const vendeBien = menu.cuadrante === "estrella" || menu.cuadrante === "vaca";
  if (frente === "pasa") return vendeBien ? "subir" : "costo";
  if (menu.cuadrante === "estrella") return "cuidar";
  if (menu.cuadrante === "vaca") return "mantener";
  if (menu.cuadrante === "interrogante") return "impulsar";
  return "sacar";
}

export function armarLinea(p: ProductoEnCarta, menu: MenuCarta | null | undefined): LineaCarta {
  const deAtelier = esDeAtelier(p);
  // Misma regla que el editor de recetas de las cafeterías (editor-receta.tsx, metaCafeteria).
  const viaInterno = !deAtelier && p.parteAtelier > 0.5;
  const meta = viaInterno ? METAS.foodCostAtelierEnCarta : metaCostoCarta(deAtelier);
  const metaPct = r1(meta * 100);
  const costoPct = p.precio && p.precio > 0 && p.costoInsumos != null && p.costoInsumos > 0 ? r1((p.costoInsumos / p.precio) * 100) : null;
  const frente: FrenteMeta | null = costoPct === null ? null
    : !viaInterno ? frenteMeta(costoPct, deAtelier)
    : costoPct > metaPct + 1e-9 ? "pasa" : costoPct > metaPct - HOLGURA_META_PTS + 1e-9 ? "en-meta" : "holgado";
  const sugerido = !p.costoInsumos || p.costoInsumos <= 0 ? 0
    : viaInterno ? precioPorFoodCost(p.costoInsumos, METAS.foodCostAtelierEnCarta) : cartaPorMeta(p.costoInsumos, deAtelier);
  const precioMeta = p.precio && sugerido > p.precio ? sugerido : null;
  const veredicto = p.fueraDeTemporada ? "temporada" : veredictoDe(frente, menu, p.vendido);
  let precioSugerido: number | null = null;
  if (veredicto === "subir" && precioMeta && p.precio) {
    const riesgo = riesgoDe(p.nombre);
    const tope = riesgo === "bajo" ? TOPE_SUBIR.bajo : riesgo === "medio" ? TOPE_SUBIR.medio : TOPE_SUBIR.poco;
    const ronda = precioRedondo(p.precio, tope);
    const nuevo = Math.min(ronda, precioMeta);
    precioSugerido = (nuevo - p.precio) / p.precio > tope * FACTOR_PASO_MAXIMO ? null : nuevo;
  }
  const extraMes = precioSugerido && p.precio && menu ? Math.round((precioSugerido - p.precio) * menu.unidadesSemana * (30 / 7)) : null;
  return { ...p, deAtelier, viaInterno, costoPct, metaPct, frente, precioMeta, precioSugerido, menu: menu ?? null, veredicto, extraMes };
}

const pos = (s: string) => { const i = (ORDEN_CARTA as readonly string[]).indexOf(s); return i < 0 ? ORDEN_CARTA.length : i; };

/**
 * La carta por sección, en el orden de la impresa. Lo retirado no sale. Lo que no está en la carta (exhibidor:
 * panes, tortas enteras, bolsas de infusión) va aparte en `fuera`.
 * `menus` = undefined mientras la matriz no llega.
 */
export function armarCarta(productos: ProductoEnCarta[], menus: Map<string, MenuCarta> | undefined): { secciones: SeccionCarta[]; fuera: LineaCarta[]; temporada: LineaCarta[]; resumen: ResumenCarta } {
  const lineas = productos.filter((p) => !p.retirado && p.precio !== null && p.precio > 0)
    .map((p) => armarLinea(p, menus === undefined ? undefined : menus.get(p.ref) ?? null));
  // De temporada (11-dic-2026): bloque propio, fuera de la carta impresa y del mostrador de todo el año.
  const deTemporada = (l: LineaCarta) => !!l.temporada && l.temporada.length > 0;
  const temporada = lineas.filter(deTemporada).sort((a, b) => Number(!!a.fueraDeTemporada) - Number(!!b.fueraDeTemporada) || a.nombre.localeCompare(b.nombre, "es"));
  const enCarta = lineas.filter((l) => !deTemporada(l) && l.seccion && l.enCarta !== false);
  const fuera = lineas.filter((l) => !deTemporada(l) && !(l.seccion && l.enCarta !== false)).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const grupos = new Map<string, LineaCarta[]>();
  for (const l of enCarta) grupos.set(l.seccion!, [...(grupos.get(l.seccion!) ?? []), l]);
  const secciones = [...grupos].sort(([a], [b]) => pos(a) - pos(b) || a.localeCompare(b, "es"))
    .map(([seccion, ls]) => ({ seccion, titulo: tituloSeccion(seccion), lineas: ls.sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) }));

  const porVeredicto = Object.fromEntries(Object.keys(VEREDICTOS).map((k) => [k, 0])) as Record<ClaveVeredicto, number>;
  for (const l of enCarta) porVeredicto[l.veredicto]++;
  let venta = 0, costo = 0;
  for (const l of enCarta) {
    if (!l.menu?.ventaMes || l.costoPct === null) continue;
    venta += l.menu.ventaMes;
    costo += (l.menu.ventaMes * l.costoPct) / 100;
  }
  return {
    secciones, fuera, temporada,
    resumen: {
      productos: enCarta.length,
      costoPctVendido: venta > 0 ? r1((costo / venta) * 100) : null,
      porVeredicto,
      extraMes: enCarta.reduce((t, l) => t + (l.extraMes ?? 0), 0),
      gananciaMes: Math.round(enCarta.reduce((t, l) => t + (l.menu?.gananciaMes ?? 0), 0)),
    },
  };
}
