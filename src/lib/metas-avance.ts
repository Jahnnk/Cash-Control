/**
 * Avance contra la meta de ventas (6-dic-2026, Sistema de Dirección → Metas).
 *
 * Una sola cuenta, sin base de datos (para probarla):
 *   · Mes terminado: vendido contra la meta.
 *   · Mes en curso: vendido contra lo que «tocaba» a la fecha (meta × días con venta ÷ días del mes),
 *     cuánto falta, cuánto hay que vender por día para llegar y en cuánto cierra al ritmo de hoy.
 *   · Mes que no empieza: solo la meta.
 *
 * Semáforo: verde = llega o va al ritmo; ámbar = a menos de 5% del ritmo; rojo = más atrás.
 */

export type EstadoMes = "terminado" | "en_curso" | "futuro";
export type TonoMeta = "bien" | "ojo" | "mal" | "neutro";

/** Ámbar: hasta 5% por debajo de lo que tocaba. */
export const MARGEN_OJO = 0.95;

export type AvanceMeta = {
  meta: number | null;
  vendido: number;
  /** Vendido ÷ meta, en %. */
  pct: number | null;
  /** Lo que tocaba vender hasta el último día con venta (solo mes en curso). */
  esperadoHoy: number | null;
  /** Al ritmo de hoy, en cuánto cierra el mes (solo mes en curso). */
  proyeccion: number | null;
  /** Meta − vendido (nunca negativo). */
  falta: number | null;
  diasRestantes: number;
  /** Lo que hay que vender cada día que queda para llegar (solo mes en curso). */
  necesitaPorDia: number | null;
  tono: TonoMeta;
};

const redondear = (n: number) => Math.round(n * 100) / 100;

function tonoDe(real: number, objetivo: number): TonoMeta {
  if (real >= objetivo) return "bien";
  if (real >= objetivo * MARGEN_OJO) return "ojo";
  return "mal";
}

export function avanceMeta(p: {
  meta: number | null;
  vendido: number;
  diasDelMes: number;
  /** Último día del mes con venta cargada (1–31); 0 = todavía nada. */
  diaCorte: number;
  estado: EstadoMes;
}): AvanceMeta {
  const meta = p.meta !== null && p.meta > 0 ? p.meta : null;
  const vendido = p.estado === "futuro" ? 0 : Math.max(0, p.vendido);
  const dia = Math.min(Math.max(0, p.diaCorte), p.diasDelMes);
  const diasRestantes = p.estado === "en_curso" ? p.diasDelMes - dia : 0;
  const base: AvanceMeta = {
    meta, vendido, pct: null, esperadoHoy: null, proyeccion: null, falta: null, diasRestantes, necesitaPorDia: null, tono: "neutro",
  };
  if (p.estado === "futuro") return base;

  const proyeccion = p.estado === "en_curso" && dia > 0 ? redondear((vendido / dia) * p.diasDelMes) : null;
  if (meta === null) return { ...base, proyeccion };

  const falta = redondear(Math.max(0, meta - vendido));
  const pct = (vendido / meta) * 100;
  if (p.estado === "terminado") return { ...base, pct, falta, tono: tonoDe(vendido, meta) };

  const esperadoHoy = redondear((meta * dia) / p.diasDelMes);
  return {
    ...base,
    pct,
    esperadoHoy,
    proyeccion,
    falta,
    necesitaPorDia: diasRestantes > 0 ? redondear(falta / diasRestantes) : null,
    // Sin un solo día cargado no hay ritmo que juzgar.
    tono: dia === 0 ? "neutro" : tonoDe(vendido, esperadoHoy),
  };
}

/** Los tres meses de un trimestre «2027-1» → ["2027-01", "2027-02", "2027-03"]. null si no es válido. */
export function mesesDelTrimestre(trimestre: string): string[] | null {
  const m = /^(\d{4})-([1-4])$/.exec(trimestre);
  if (!m) return null;
  const inicio = (Number(m[2]) - 1) * 3 + 1;
  return [0, 1, 2].map((i) => `${m[1]}-${String(inicio + i).padStart(2, "0")}`);
}

/** El trimestre de un mes «2026-12» → «2026-4». */
export function trimestreDe(mes: string): string {
  return `${mes.slice(0, 4)}-${Math.floor((Number(mes.slice(5, 7)) - 1) / 3) + 1}`;
}

/** Trimestre vecino: n = 1 el siguiente, −1 el anterior. */
export function trimestreMas(trimestre: string, n: number): string {
  const [y, q] = trimestre.split("-").map(Number);
  const indice = y * 4 + (q - 1) + n;
  return `${Math.floor(indice / 4)}-${(indice % 4) + 1}`;
}

// ───────────── Contra el mismo mes del año pasado (pedido de Jahnn, 7-dic-2026) ─────────────

/** El mismo mes un año antes: «2027-02» → «2026-02». */
export function mismoMesAnioPasado(mes: string): string {
  return `${Number(mes.slice(0, 4)) - 1}-${mes.slice(5, 7)}`;
}

/**
 * Cuánto sube la meta contra lo que se vendió el mismo mes del año pasado, en %.
 * Ej.: vendió 100 y la meta es 115 → +15. null si falta la meta o no hubo venta ese mes.
 */
export function aumentoContra(meta: number | null, anioPasado: number | null): number | null {
  if (meta === null || meta <= 0 || anioPasado === null || anioPasado <= 0) return null;
  return Math.round(((meta / anioPasado) - 1) * 10000) / 100;
}

/**
 * El camino inverso de `aumentoContra` (9-dic-2026, pedido de Jahnn): escribe el % y el sistema calcula la meta.
 * Ej.: vendió 39,854.07 y quiere −10% → meta 35,868.66. Se redondea al céntimo (cuentas en céntimos enteros
 * para no arrastrar decimales de coma flotante). null si no hay venta con qué comparar o el % deja la meta en 0.
 */
export function metaDesdeAumento(referencia: number | null, pct: number): number | null {
  if (referencia === null || referencia <= 0 || !Number.isFinite(pct) || pct <= -100) return null;
  const centimos = Math.round(Math.round(referencia * 100) * (100 + pct) / 100);
  return centimos > 0 ? centimos / 100 : null;
}
