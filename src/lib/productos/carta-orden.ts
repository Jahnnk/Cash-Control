/**
 * El orden de los productos dentro de cada sección de la carta (pedido de Jahnn, 1-ene-2027: «agarrarlos y
 * arrastrarlos»). Puro. Se guarda en app_settings (clave `carta_orden`) como { sección: [ref, ref…] }: una sola fila.
 * Sección sin orden guardado = por nombre, como siempre. Lo que no está en la lista (producto nuevo o que cambió de
 * sección) va al final de su sección, por nombre.
 */

export type OrdenCarta = Record<string, string[]>;

export const CLAVE_ORDEN_CARTA = "carta_orden";
const MAX_PRODUCTOS = 300;

/** Lo que pide guardar la pantalla, revisado: null = no sirve. */
export function validarOrden(seccion: unknown, refs: unknown): { seccion: string; refs: string[] } | null {
  if (typeof seccion !== "string" || !seccion.trim() || seccion.length > 60) return null;
  if (!Array.isArray(refs) || refs.length === 0 || refs.length > MAX_PRODUCTOS) return null;
  if (!refs.every((r): r is string => typeof r === "string" && r.trim() !== "" && r.length <= 40)) return null;
  if (new Set(refs).size !== refs.length) return null;
  return { seccion, refs };
}

/** Lo guardado en la base, sin lo que no tenga la forma correcta. */
export function limpiarOrden(valor: unknown): OrdenCarta {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
  return Object.fromEntries(Object.entries(valor).filter(([s, refs]) => validarOrden(s, refs) !== null)) as OrdenCarta;
}

/** Los productos de una sección en su orden. No cambia la lista que recibe. */
export function ordenarSeccion<T extends { ref: string; nombre: string }>(lineas: T[], refs: string[] | undefined): T[] {
  const lugar = new Map((refs ?? []).map((r, i) => [r, i]));
  const de = (l: T) => lugar.get(l.ref) ?? Number.MAX_SAFE_INTEGER;
  return [...lineas].sort((a, b) => de(a) - de(b) || a.nombre.localeCompare(b.nombre, "es"));
}
