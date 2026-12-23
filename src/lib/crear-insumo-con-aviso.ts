/**
 * Crear un insumo avisando si ya está en la otra lista (Atelier ↔ cafeterías). 23-dic-2026: Jahnn creó de nuevo un
 * jamón que ya existía en la lista de Atelier porque nada se lo dijo. Se usa en el navegador (pregunta con confirm).
 */
import { crearInsumoNuevo } from "@/app/actions/nueva-receta";

type Entrada = Parameters<typeof crearInsumoNuevo>[0];

const POR: Record<string, string> = { kg: "kg", l: "litro", und: "unidad" };
const precio = (n: number, u: string) => `S/ ${n.toFixed(2)} por ${POR[u] ?? u}`;

export async function crearInsumoConAviso(input: Entrada): ReturnType<typeof crearInsumoNuevo> {
  const r = await crearInsumoNuevo(input);
  if (r.ok || !r.enOtraLista) return r;
  const o = r.enOtraLista;
  const seguir = window.confirm(
    `«${o.nombre}» ya está en la lista de ${o.lista}, a ${precio(o.precio, o.unidad)}.\n\n`
    + `¿Agregarlo también a esta lista a ${precio(input.precio, input.unidad)}? Quedan conectados, cada lista con su precio.`,
  );
  return seguir ? crearInsumoNuevo({ ...input, confirmado: true }) : r;
}
