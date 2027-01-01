/**
 * ¿Un producto de la carta está archivado? (pedido de Jahnn, 1-ene-2027: «archivar los que ya no se venden», como una
 * cookie sin ventas desde hace 3 meses). Puro. Todo vive en productos_archivados, con dos clases de clave:
 *   · el nombre de Byte (claveByte), como siempre: lo comparte con Productos;
 *   · `carta:<ref>`, el producto de la carta. Hace falta porque lo que ya no se vende no trae nombre de Byte, y por
 *     nombre no se puede: «Papaya» es un jugo y un batido.
 * Con ventas recientes deciden sus nombres de Byte (si vuelve a venderse, vuelve a la carta). Sin ventas recientes
 * decide su clave de la carta, o su nombre completo si se archivó desde Productos. Esto último, solo si el nombre de
 * la carta dice lo mismo: archivar la marca vieja «Agua Andea» no saca «Agua Mineral», que es el mismo renglón.
 */

import { claveByte, nombreParaEnlazar } from "./costos-carta";

export const CLAVE_CARTA = "carta:";
/** La clave de un producto de la carta; null si la ref no tiene forma de ref (CF-011, AT-S006, AT-101a). */
export const claveCarta = (ref: unknown): string | null =>
  (typeof ref === "string" && /^[A-Za-z]{2,4}-[A-Za-z0-9]{1,20}$/.test(ref) ? CLAVE_CARTA + ref : null);

export function archivoDeCarta(
  p: { ref: string; nombre: string; nombreCarta?: string | null; nombreEnlace?: string | null },
  byte: { clave: string; archivado: boolean }[],
  archivados: Set<string>,
): { retirado: boolean; claves: string[] } {
  const completo = claveByte(p.nombre);
  const mismoNombre = claveByte(nombreParaEnlazar(p) ?? "").split(" ").every((w) => !w || completo.split(" ").includes(w));
  const propias = [claveCarta(p.ref), mismoNombre ? completo : null].filter((c): c is string => !!c && archivados.has(c));
  const claves = [...new Set([...byte.filter((b) => b.archivado).map((b) => b.clave), ...propias])];
  return { retirado: byte.length > 0 ? byte.every((b) => b.archivado) : propias.length > 0, claves };
}
