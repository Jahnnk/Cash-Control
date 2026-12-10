/**
 * Un producto de la carta, una sola fila en la matriz (10-dic-2026). Byte lo llama distinto en cada sede
 * («CARROT CAKE PORCIÓN» en Fonavi, «CARROT CAKE» en Centro): la matriz los agrupaba por nombre y la ficha veía solo
 * una sede. Aquí se juntan los nombres que caen en la MISMA ref de la carta: por sede queda el que más vende de esa
 * sede (si una sede tiene dos, como una «PROMO MOSTRADOR», la otra sigue aparte, igual que antes).
 */

import type { ProductoMatriz } from "./matriz-carta";

export function unirPorFicha(matriz: ProductoMatriz[], refDe: (p: ProductoMatriz) => string | null): ProductoMatriz[] {
  const grupos = new Map<string, ProductoMatriz[]>();
  for (const p of matriz) {
    const ref = refDe(p);
    if (!ref) continue;
    grupos.set(ref, [...(grupos.get(ref) ?? []), p]);
  }
  const fuera = new Set<string>();
  const unidos: ProductoMatriz[] = [];
  for (const lista of grupos.values()) {
    if (lista.length < 2) continue;
    // Por sede, el nombre que más vende ahí.
    const porSede = new Map<number, { p: ProductoMatriz; s: ProductoMatriz["sedes"][number] }>();
    for (const p of lista) for (const s of p.sedes) {
      const ya = porSede.get(s.businessId);
      if (!ya || s.unidadesSemana > ya.s.unidadesSemana) porSede.set(s.businessId, { p, s });
    }
    const aportan = new Set([...porSede.values()].map((x) => x.p));
    // Si un solo nombre gana en todas las sedes, no hay nada que juntar.
    if (aportan.size < 2) continue;
    const total = (p: ProductoMatriz) => p.sedes.reduce((t, s) => t + s.unidadesSemana, 0);
    const base = [...aportan].reduce((a, b) => (total(b) > total(a) ? b : a));
    for (const p of aportan) fuera.add(p.clave);
    unidos.push({ ...base, sedes: [...porSede.values()].map((x) => x.s).sort((a, b) => a.businessId - b.businessId) });
  }
  return [...matriz.filter((p) => !fuera.has(p.clave)), ...unidos];
}
