/**
 * Objetivos mensuales · qué cambia al guardar el formulario «Editar» de un mes (27-dic-2026).
 * Puro: compara lo guardado con lo escrito y devuelve solo lo que cambió, con su valor anterior y el nuevo.
 */

export type Campo = "venta" | "meta" | "ebitda" | "margen";
/** Lo que hay en el formulario. null = quitar lo escrito a mano (volver al valor del sistema o quedarse sin meta). */
export type Escrito = Record<Campo, string | null>;
export type CambioMes = { campo: Campo; antes: number | null; ahora: number | null };

const LIMITES: Record<Campo, { ok: (n: number) => boolean; error: string }> = {
  venta: { ok: (n) => n > 0, error: "La venta del mes completo debe ser mayor a cero." },
  meta: { ok: (n) => n > 0, error: "La meta de venta debe ser mayor a cero." },
  ebitda: { ok: (n) => n >= -50 && n <= 80, error: "El EBITDA objetivo debe estar entre −50% y 80%." },
  margen: { ok: (n) => n >= -50 && n <= 95, error: "El margen bruto debe estar entre −50% y 95%." },
};
/** Con cuántos decimales se escribe cada campo. */
const DECIMALES: Record<Campo, number> = { venta: 2, meta: 2, ebitda: 1, margen: 1 };

/** «1,234.50», «4.5%» o «−2.5» → número. null = vacío o no es un número. */
export function leerNumero(texto: string): number | null {
  const limpio = texto.replace(/[,%\s]/g, "").replace(/^S\//i, "").replace(/−/g, "-");
  if (limpio === "") return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

export const textoDe = (campo: Campo, n: number | null) => (n === null ? "" : n.toFixed(DECIMALES[campo]));

export function cambiosDelMes(guardado: Record<Campo, number | null>, escrito: Escrito): { cambios: CambioMes[]; errores: string[] } {
  const cambios: CambioMes[] = [], errores: string[] = [];
  for (const campo of ["venta", "meta", "ebitda", "margen"] as const) {
    const antes = guardado[campo], texto = escrito[campo];
    if (texto === null) { cambios.push({ campo, antes, ahora: null }); continue; }
    // Sin tocar: no es un cambio, aunque lo guardado tenga más decimales que la casilla.
    if (texto.trim() === textoDe(campo, antes)) continue;
    const n = leerNumero(texto);
    if (n === null || !LIMITES[campo].ok(n)) { errores.push(LIMITES[campo].error); continue; }
    const ahora = Number(n.toFixed(DECIMALES[campo]));
    if (ahora !== antes) cambios.push({ campo, antes, ahora });
  }
  return { cambios, errores };
}
