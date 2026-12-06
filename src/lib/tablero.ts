/**
 * El tablero principal del Dashboard de Grupo (pedido de Jahnn, 6-dic-2026) · cálculo PURO.
 *
 * «Quiero que de manera definitiva y confiable me ayudes a ver estos datos en la pantalla principal»: ventas por sede,
 * margen bruto, EBITDA (S/ y %) y el flujo de caja: si de verdad generamos dinero y si hay liquidez para pagar.
 *
 * No hay cálculo nuevo de resultados: margen bruto y EBITDA salen de las mismas líneas de «De cada S/ 100»
 * (lib/cada-100.ts), así que cuadran con la sección 4 y con Reportes. Lo nuevo es ordenar la caja:
 *   · A · La operación         — ¿el negocio genera dinero?
 *   · B · Deudas y préstamos   — bancos, familia y entre sedes (en el Grupo, los de entre sedes se cancelan).
 *   · C · Ahorro, equipos y socios.
 *   · Liquidez: banco y caja de hoy contra los pagos de los próximos 30 días, sin contar lo que se venda.
 */

import type { Cada100, Tono } from "./cada-100";
import type { PartesCaja } from "./seis-cifras";

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;

export type ResultadoTablero = {
  /** La venta sobre la que se mide (la del mes; en el mes abierto, al ritmo actual). */
  ventas: number | null;
  margenBruto: number | null;
  margenPct: number | null;
  ebitda: number | null;
  ebitdaPct: number | null;
  ebitdaTono: Tono;
  /** Meta del EBITDA (% de la venta). */
  ebitdaMeta: number | null;
  estimado: boolean;
  provisional: boolean;
  /** Por qué no hay margen ni EBITDA. */
  porque: string | null;
};

/** Margen bruto y EBITDA a partir de las líneas de «De cada S/ 100»: margen = venta − costos variables. */
export function resultadoDe(c: Cada100 | null | undefined): ResultadoTablero {
  const vacio: ResultadoTablero = {
    ventas: c?.ventas ?? null, margenBruto: null, margenPct: null, ebitda: null, ebitdaPct: null, ebitdaTono: "neutro", ebitdaMeta: null,
    estimado: false, provisional: false, porque: c?.porque ?? "Sin datos",
  };
  if (!c || c.modo === "sin-datos" || c.ventas === null || c.ventas <= 0) return vacio;
  const v = c.lineas.find((l) => l.clave === "variables");
  const e = c.lineas.find((l) => l.clave === "ebitda");
  if (!v || !e) return vacio;
  return {
    ventas: c.ventas,
    margenBruto: r2(c.ventas - v.monto),
    margenPct: r1(100 - (v.monto / c.ventas) * 100),
    ebitda: e.monto,
    ebitdaPct: e.cien,
    ebitdaTono: e.tono,
    ebitdaMeta: e.meta,
    estimado: c.modo === "estimado",
    provisional: c.provisional,
    porque: null,
  };
}

export type CajaTablero = {
  operacion: number;
  financiamiento: number;
  ahorroInversion: number;
  /** A + B + C = entró − salió: lo que cambió el banco y la caja en el mes. */
  cambio: number;
};

/** Las tres partes de la caja, cada una como entró − salió. null si no hay Excel del mes. */
export function cajaDe(p: PartesCaja | null | undefined): CajaTablero | null {
  if (!p) return null;
  const neto = (k: keyof PartesCaja) => r2(p[k].entro - p[k].salio);
  const operacion = neto("operacion"), financiamiento = neto("financiamiento"), ahorroInversion = neto("ahorroInversion");
  return { operacion, financiamiento, ahorroInversion, cambio: r2(operacion + financiamiento + ahorroInversion) };
}

/** Lo que una sede paga en un mes normal, para la liquidez. */
export type PagosMes = {
  /** Promedio de lo que pagó la operación en los meses cerrados de referencia. */
  operacion: number;
  /** Cuotas de deuda de un mes: las de Financiamientos y, para Atelier, las de los préstamos entre sedes. */
  cuotas: number;
  /** Los meses usados para el promedio (YYYY-MM). */
  meses: string[];
};

export type LiquidezTablero = {
  saldo: number | null;
  /** Pagos de los próximos 30 días. */
  pagos: number | null;
  /** Saldo − pagos. */
  sobra: number | null;
  /** Cuántas semanas de pagos cubre el saldo de hoy. */
  semanas: number | null;
  tono: Tono;
  /** Fondos mutuos: reserva aparte, no se cuenta en el saldo. */
  fondos: number;
};

/** Semanas de pagos: 4 o más = bien; 2 a 4 = ojo; menos de 2 = mal. */
export const SEMANAS_BIEN = 4;
export const SEMANAS_OJO = 2;

export function liquidezDe(saldo: number | null, pagos: PagosMes | null, fondos = 0): LiquidezTablero {
  const total = pagos && pagos.meses.length > 0 ? r2(pagos.operacion + pagos.cuotas) : null;
  if (saldo === null || total === null || total <= 0) {
    return { saldo, pagos: total, sobra: null, semanas: null, tono: "neutro", fondos: r2(fondos) };
  }
  const semanas = r1(Math.max(0, saldo) / ((total / 30) * 7));
  return {
    saldo, pagos: total, sobra: r2(saldo - total), semanas,
    tono: semanas >= SEMANAS_BIEN ? "bien" : semanas >= SEMANAS_OJO ? "ojo" : "mal",
    fondos: r2(fondos),
  };
}

/** El promedio de lo que pagó la operación en los meses que tienen la caja separada en partes. */
export function promedioPagos(meses: { mes: string; partes: PartesCaja | null | undefined }[], cuotas: number): PagosMes | null {
  const con = meses.filter((m) => m.partes);
  if (con.length === 0) return null;
  return {
    operacion: r2(con.reduce((t, m) => t + m.partes!.operacion.salio, 0) / con.length),
    cuotas: r2(cuotas),
    meses: con.map((m) => m.mes),
  };
}

/** Los `n` meses cerrados antes de `mesActual` (el más reciente al final). */
export function mesesCerradosAntes(mesActual: string, n = 3): string[] {
  const [y, m] = mesActual.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - (n - i), 1)).toISOString().slice(0, 7));
}

// ─────────────────────────── Evolución mes a mes (6-dic-2026) ───────────────────────────

/** Un mes cerrado de una sede (o del grupo) en la serie: las mismas cinco cifras del tablero. */
export type PuntoSerie = {
  mes: string;
  ventas: number | null;
  margenBruto: number | null;
  margenPct: number | null;
  ebitda: number | null;
  ebitdaPct: number | null;
  utilidad: number | null;
  utilidadPct: number | null;
  /** Flujo de caja de la operación (parte A). */
  flujo: number | null;
  /** El Excel no llega a fin de mes: la cifra puede cambiar. */
  provisional: boolean;
};

export function puntoDeSerie(mes: string, cada: Cada100 | null | undefined, ganancia: number | null | undefined, gananciaPct: number | null | undefined, partes: PartesCaja | null | undefined): PuntoSerie {
  const r = resultadoDe(cada);
  const tieneResultado = r.margenBruto !== null;
  return {
    mes,
    ventas: r.ventas,
    margenBruto: r.margenBruto, margenPct: r.margenPct,
    ebitda: r.ebitda, ebitdaPct: r.ebitdaPct,
    utilidad: tieneResultado ? ganancia ?? null : null, utilidadPct: tieneResultado ? gananciaPct ?? null : null,
    flujo: cajaDe(partes)?.operacion ?? null,
    provisional: r.provisional,
  };
}

/** Los meses de `desde` a `hasta`, los dos incluidos (YYYY-MM). Vacío si están al revés. */
export function mesesEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  let [y, m] = desde.split("-").map(Number);
  const [yh, mh] = hasta.split("-").map(Number);
  while (y < yh || (y === yh && m <= mh)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** El primer mes con datos de las tres sedes (Excel desde abril 2026). */
export const PRIMER_MES_TABLERO = "2026-04";
/** Tope de meses en el gráfico (cada mes se calcula entero). */
export const MAX_MESES_SERIE = 12;
