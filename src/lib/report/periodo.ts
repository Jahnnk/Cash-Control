/**
 * Reporte ejecutivo por RANGO DE MESES (pedido de Jahnn, 1-dic-2026: «poder escoger un lapso de tiempo,
 * ahora solo se puede escoger un mes específico»). Se eligen meses enteros (desde–hasta): las cifras siempre
 * salen de meses cerrados, cuadran con el Excel y el presupuesto se suma sin repartir días.
 *
 * El motor sigue igual: el «mes del reporte» pasa a ser el periodo, y se compara con el periodo anterior del
 * mismo largo (jun–ago contra sep–nov). Con un solo mes, todo queda exactamente como antes.
 */

export type Periodo = {
  /** Primer mes (YYYY-MM). */
  desde: string;
  /** Último mes (YYYY-MM). */
  hasta: string;
  /** Cuántos meses abarca (1 = reporte de un mes, como siempre). */
  meses: number;
};

export const MAX_MESES_PERIODO = 12;

/** Mes desplazado `n` meses (n negativo = hacia atrás). */
export function sumarMeses(mes: string, n: number): string {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Los meses del rango, del más antiguo al más nuevo. */
export function mesesDelRango(desde: string, hasta: string): string[] {
  const out: string[] = [];
  for (let m = desde; m <= hasta && out.length < 60; m = sumarMeses(m, 1)) out.push(m);
  return out;
}

const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
const parte = (mes: string) => { const [y, m] = mes.split("-").map(Number); return { y, m: m - 1 }; };
const may = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «Septiembre a noviembre 2026» · «Diciembre 2025 a febrero 2026» · «Noviembre 2026» (un mes). */
export function etiquetaPeriodo(desde: string, hasta: string): string {
  const a = parte(desde), b = parte(hasta);
  if (desde === hasta) return may(`${MESES_LARGOS[a.m]} ${a.y}`);
  return a.y === b.y
    ? may(`${MESES_LARGOS[a.m]} a ${MESES_LARGOS[b.m]} ${b.y}`)
    : may(`${MESES_LARGOS[a.m]} ${a.y} a ${MESES_LARGOS[b.m]} ${b.y}`);
}

/** Rótulo corto para gráficos y tablas: «jun–ago 26» (con un mes, «2026-06» como siempre). */
export function rotuloCorto(desde: string, hasta: string): string {
  if (desde === hasta) return desde;
  const a = parte(desde), b = parte(hasta);
  const yy = (y: number) => String(y).slice(2);
  return a.y === b.y
    ? `${MESES_CORTOS[a.m]}–${MESES_CORTOS[b.m]} ${yy(b.y)}`
    : `${MESES_CORTOS[a.m]} ${yy(a.y)}–${MESES_CORTOS[b.m]} ${yy(b.y)}`;
}

/**
 * Los textos del motor hablan de «el mes», «el mes anterior», «promedio de 3 meses». En un reporte de varios
 * meses eso es falso: es el periodo, el periodo anterior y el promedio de los 3 periodos previos. Esta función
 * cambia las palabras (solo se usa cuando el reporte abarca más de un mes).
 */
const CAMBIOS: [RegExp, string][] = [
  [/\bpromedio de (?:los )?(?:3|tres) meses(?: previos| anteriores)?/g, "promedio de los 3 periodos previos"],
  [/\bPromedio de (?:los )?(?:3|tres) meses(?: previos| anteriores)?/g, "Promedio de los 3 periodos previos"],
  [/\bprom\. ?3 ?m(?:eses)?\b/g, "prom. 3 periodos"],
  [/\bProm\. ?3 ?m(?:eses)?\b/g, "Prom. 3 periodos"],
  [/\bpromedio (?:de )?3m\b/g, "promedio de 3 periodos"],
  [/\bPromedio (?:de )?3m\b/g, "Promedio de 3 periodos"],
  [/\b3m\b/g, "3 periodos"],
  [/\b(\d+|tres|cuatro) meses\b/g, "$1 periodos"],
  [/\bmensual(es)?\b/g, "del periodo"],
  [/\bMensual(es)?\b/g, "Del periodo"],
  [/\bmeses\b/g, "periodos"],
  [/\bMeses\b/g, "Periodos"],
  [/\bmes\b/g, "periodo"],
  [/\bMes\b/g, "Periodo"],
  [/\bMES\b/g, "PERIODO"],
];

export function aPeriodo(texto: string): string {
  let t = texto;
  for (const [re, por] of CAMBIOS) t = t.replace(re, por);
  return t;
}

/** Aplica `aPeriodo` a todos los textos de un objeto (sin tocar las claves ni los que se piden saltar). */
export function textosAPeriodo<T>(valor: T, saltar: Set<unknown> = new Set()): T {
  const ir = (v: unknown): unknown => {
    if (saltar.has(v)) return v;
    if (typeof v === "string") return aPeriodo(v);
    if (Array.isArray(v)) return v.map(ir);
    if (v && typeof v === "object") {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) o[k] = ir(x);
      return o;
    }
    return v;
  };
  return ir(valor) as T;
}
