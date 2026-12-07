/**
 * Objetivos mensuales · la escalera del EBITDA (pedido de Jahnn, 7-dic-2026) · cálculo PURO.
 *
 * «La meta a finalizar el año será llegar a X% de EBITDA por sede, y tiene que ser progresivo, mes a mes».
 * Escalera pareja: cada mes sube lo mismo, desde el punto de partida hasta la meta de diciembre.
 *   · Partida = el EBITDA % de diciembre del año anterior si tiene meta; si no, el de hoy (promedio de los
 *     últimos meses cerrados, el mismo «hoy» del simulador de palancas).
 * Las metas se guardan por sede y mes (tabla metas_ebitda) y se pueden ajustar a mano mes por mes.
 */

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Los `n` escalones de `partida` a `metaFinal`: el primero ya sube un paso y el último es la meta exacta. */
export function escaleraEbitda(partida: number, metaFinal: number, n = 12): number[] {
  if (!Number.isFinite(partida) || !Number.isFinite(metaFinal) || !Number.isInteger(n) || n < 1) return [];
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? r1(metaFinal) : r1(partida + ((metaFinal - partida) * (i + 1)) / n)));
}

/** Cuántos puntos sube cada mes (lo mismo todos los meses). */
export function pasoMensual(partida: number, metaFinal: number, n = 12): number {
  return n > 0 ? r1((metaFinal - partida) / n) : 0;
}

/** Los 12 meses de un año (YYYY-MM). */
export function mesesDelAnio(anio: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`);
}

/** Puntos de diferencia entre dos % (null si falta alguno). */
export function diferenciaPuntos(meta: number | null, antes: number | null): number | null {
  return meta === null || antes === null ? null : r1(meta - antes);
}

/** Un % de EBITDA válido para guardar como meta: entre −50 y 80, con un decimal. null = no válido. */
export function metaEbitdaValida(n: unknown): number | null {
  if (typeof n !== "number" || !Number.isFinite(n) || n < -50 || n > 80) return null;
  return r1(n);
}

// ─────────────── Escalera con temporada (pedido de Jahnn, 7-dic-2026: «Sí, ajústala») ───────────────

/**
 * La escalera pareja más la temporada de cada mes: los meses fuertes piden más y los flojos menos.
 *   · temporada[i] = cuántos puntos se aparta ese mes de lo normal (null = sin dato: no se mueve).
 *       - Con historia: EBITDA real del mismo mes del año anterior − el promedio de esos meses.
 *       - Sin historia pero con meta de venta: EBITDA con esa venta y los costos de hoy − el EBITDA de hoy
 *         (así entra, por ejemplo, un enero con días cerrados).
 *   · Se usa solo una parte (`peso`, por defecto la mitad): un año de historia es poco para copiarlo entero.
 *   · `tope`: ningún mes se mueve más de esos puntos (un mes raro, como uno con un gasto grande, no manda).
 *   · piso[i] = lo que la sede ya logró ese mes el año anterior: la meta nunca queda por debajo.
 *   · Diciembre (el último) es siempre la meta final.
 */
export function escaleraConTemporada(p: {
  partida: number; metaFinal: number; temporada: (number | null)[]; piso: (number | null)[]; peso?: number; tope?: number;
}): number[] {
  const n = p.temporada.length;
  const base = escaleraEbitda(p.partida, p.metaFinal, n);
  if (base.length === 0) return [];
  const peso = p.peso ?? 0.5, tope = p.tope ?? 8;
  return base.map((v, i) => {
    if (i === n - 1) return r1(p.metaFinal);
    const t = p.temporada[i];
    const ajuste = t === null || !Number.isFinite(t) ? 0 : Math.max(-tope, Math.min(tope, t * peso));
    const piso = p.piso[i];
    return r1(Math.max(v + ajuste, piso ?? -Infinity));
  });
}
