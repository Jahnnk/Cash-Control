/**
 * PRECIOS POR REVISAR · MOTOR (puro). Pedido de Jahnn, 17-dic-2026: «que me llegue una alerta para considerar el
 * cambio de precio en la receta, pero no cada semana: la manzana sube de 3.50 a 7 y a la semana vuelve a 3.50».
 *
 * Dos filtros:
 *   1. PERSISTENCIA: no se compara la receta con la última compra sino con el PRECIO TÍPICO = la mediana de las compras
 *      reales (Control de Caja) de las últimas semanas. Un pico aislado no mueve la mediana; un precio que se queda, sí.
 *   2. IMPORTANCIA: solo avisa si la diferencia mueve al menos `MINIMO_SOLES_MES` al mes (gasto del insumo × diferencia).
 * El margen depende del tipo de insumo: lo fresco (frutas, verduras, carnes, huevos) se mueve cada semana y tiene más
 * margen y una ventana corta; lo demás casi no se mueve, y cuando sube suele quedarse.
 * Avisa en los dos sentidos: si se compra más barato, la receta también está mal.
 * «Es temporal» silencia el insumo `DIAS_TEMPORAL` días. Solo Jahnn cambia el precio de la receta.
 */

export type TipoInsumo = "fresco" | "estable";
export const CATEGORIAS_FRESCAS = ["Frutas y Verduras", "Carnes y Embutidos", "Huevos"];
/** Cuánto puede alejarse el precio típico del de la receta sin avisar (%). */
export const MARGEN_PCT: Record<TipoInsumo, number> = { fresco: 10, estable: 5 };
/** Días de compras que cuentan para el precio típico. */
export const VENTANA_DIAS: Record<TipoInsumo, number> = { fresco: 28, estable: 60 };
/** Compras mínimas (en días distintos) para hablar de un precio que se queda. */
export const MINIMO_COMPRAS: Record<TipoInsumo, number> = { fresco: 2, estable: 1 };
export const MINIMO_SOLES_MES = 20;
export const DIAS_TEMPORAL = 28;

export type CompraReal = { origen: string; sku: string; fecha: string; precio: number; proveedor: string };

export type InsumoParaRevisar = {
  origen: string; sku: string; nombre: string; unidad: string; categoria: string;
  /** Precio de la receta hoy. */
  precio: number;
  /** Gasto al mes por lo que venden las cafeterías (S/). */
  gastoMes: number;
};

/** «Es temporal»: hasta cuándo no avisa y a qué precio típico se dijo. */
export type Temporal = { hasta: string; precio: number; por: string };

export type PrecioPorRevisar = InsumoParaRevisar & {
  tipo: TipoInsumo;
  tipico: number;
  /** Diferencia del precio típico contra la receta (%). Positiva = se compra más caro. */
  diferenciaPct: number;
  /** Lo que la diferencia mueve al mes (S/). */
  impactoMes: number;
  compras: { fecha: string; precio: number; proveedor: string }[];
};

export type ResultadoRevision = {
  lista: PrecioPorRevisar[];
  /** Los que avisarían pero se marcaron como temporales. */
  temporales: (PrecioPorRevisar & { hasta: string })[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10000) / 10000;

export const claveInsumo = (origen: string, sku: string) => `${origen}|${sku.trim().toUpperCase()}`;
export const tipoDe = (categoria: string): TipoInsumo => (CATEGORIAS_FRESCAS.includes(categoria) ? "fresco" : "estable");

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function mediana(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** El precio típico de las compras de la ventana, o null si no hay compras suficientes para decir que se queda. */
export function precioTipico(compras: { fecha: string; precio: number }[], hoy: string, tipo: TipoInsumo): number | null {
  const desde = sumarDias(hoy, -VENTANA_DIAS[tipo]);
  const dentro = compras.filter((c) => c.fecha >= desde && c.fecha <= hoy && c.precio > 0);
  if (new Set(dentro.map((c) => c.fecha)).size < MINIMO_COMPRAS[tipo]) return null;
  return r4(mediana(dentro.map((c) => c.precio)));
}

export function preciosPorRevisar(
  insumos: InsumoParaRevisar[], compras: CompraReal[], hoy: string, temporales: Record<string, Temporal> = {},
): ResultadoRevision {
  const porInsumo = new Map<string, CompraReal[]>();
  for (const c of compras) {
    const k = claveInsumo(c.origen, c.sku);
    const l = porInsumo.get(k);
    if (l) l.push(c); else porInsumo.set(k, [c]);
  }
  const lista: PrecioPorRevisar[] = [];
  const silenciados: ResultadoRevision["temporales"] = [];
  for (const i of insumos) {
    if (!(i.precio > 0)) continue;
    const k = claveInsumo(i.origen, i.sku);
    const tipo = tipoDe(i.categoria);
    const cs = porInsumo.get(k) ?? [];
    const tipico = precioTipico(cs, hoy, tipo);
    if (tipico === null) continue;
    const diferenciaPct = r1((tipico / i.precio - 1) * 100);
    if (Math.abs(diferenciaPct) < MARGEN_PCT[tipo]) continue;
    const impactoMes = r2(i.gastoMes * (tipico / i.precio - 1));
    if (Math.abs(impactoMes) < MINIMO_SOLES_MES) continue;
    const desde = sumarDias(hoy, -VENTANA_DIAS[tipo]);
    const fila: PrecioPorRevisar = {
      ...i, tipo, tipico, diferenciaPct, impactoMes,
      compras: cs.filter((c) => c.fecha >= desde && c.fecha <= hoy).sort((a, b) => b.fecha.localeCompare(a.fecha))
        .map((c) => ({ fecha: c.fecha, precio: r4(c.precio), proveedor: c.proveedor })),
    };
    const t = temporales[k];
    if (t && t.hasta >= hoy) silenciados.push({ ...fila, hasta: t.hasta });
    else lista.push(fila);
  }
  const orden = (a: PrecioPorRevisar, b: PrecioPorRevisar) => Math.abs(b.impactoMes) - Math.abs(a.impactoMes);
  return { lista: lista.sort(orden), temporales: silenciados.sort(orden) };
}
