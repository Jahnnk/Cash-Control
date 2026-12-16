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
