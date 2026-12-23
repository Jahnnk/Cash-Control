/**
 * El costo de una receta repartido por insumo, con las recetas del SISTEMA · MOTOR (puro).
 *
 * 23-dic-2026: el gasto al mes y los críticos de Insumos salían del desglose que trajo el Excel de pricing, aunque la
 * receta ya hubiera cambiado aquí: el Jugo de Naranja sumaba en «Zumo de Naranja» y no en «Naranja para jugo».
 * Las sub-recetas se abren hasta llegar a los insumos. Lo que la cafetería le compra a Atelier (ref AT-…, sin receta
 * en la lista de las cafeterías) es una hoja, a su precio interno.
 */

import type { CostoPreparacion } from "@/lib/costos-preparaciones";
import { palabrasClave, parecidas } from "@/lib/insumos-ficha";
import { costoDeReceta, costoIngrediente } from "@/lib/recetas";
import type { AporteInsumo } from "./desglose-insumos";

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Para una lista de costos (la de Atelier o la de las cafeterías), da el desglose de UNA unidad (o kg, o litro) de un
 * ítem. Suma lo mismo que su costo. null = no tiene receta, o le falta el precio de algún ingrediente.
 */
export function desglosador(catalogo: CostoPreparacion[]): (ref: string) => AporteInsumo[] | null {
  const porRef = new Map<string, CostoPreparacion>();
  for (const i of catalogo) { porRef.set(i.ref, i); if (i.reemplaza) porRef.set(i.reemplaza, i); }
  const recetas = catalogo.filter((i) => i.tipo !== "insumo" && i.costo > 0);
  /**
   * Un «insumo» que en realidad se prepara: «Pollo sancochado (bolsa 50 g)» es la sub-receta «Pollo sancochado». Se
   * reconoce por el nombre Y el mismo costo por la misma unidad; así el gasto llega a la pechuga, que es lo que se compra.
   */
  const preparado = (i: CostoPreparacion) => {
    const n = palabrasClave(i.nombre);
    return recetas.find((r) => r.unidad === i.unidad && Math.abs(r.costo / i.costo - 1) < 0.0005 && parecidas(n, palabrasClave(r.nombre)));
  };
  const memo = new Map<string, Map<string, AporteInsumo> | null>();
  const enCurso = new Set<string>();

  /** Costo por insumo de una unidad del ítem, ya a la escala de su costo de hoy. */
  function abrir(item: CostoPreparacion): Map<string, AporteInsumo> | null {
    if (memo.has(item.ref)) return memo.get(item.ref)!;
    if (item.tipo === "insumo" || !item.detalle || item.detalle.ingredientes.length === 0 || enCurso.has(item.ref)) return null;
    enCurso.add(item.ref);
    const out = new Map<string, AporteInsumo>();
    const buscar = (ref: string) => porRef.get(ref) ?? null;
    let ok = costoDeReceta(item.tipo, item.detalle, buscar).faltantes.length === 0;
    for (const g of ok ? item.detalle.ingredientes : []) {
      const directo = buscar(g.ref!)!;
      const costo = costoIngrediente(directo, g.cantidad, g.unidad)!;
      const sub = (directo.tipo === "insumo" && directo.costo > 0 ? preparado(directo) : null) ?? directo;
      const partes = abrir(sub);
      const lineas = partes && sub.costo > 0 ? [...partes.values()].map((x) => ({ ...x, costo: (x.costo / sub.costo) * costo })) : [{ sku: sub.ref, nombre: sub.nombre, costo }];
      for (const x of lineas) {
        const k = x.sku!.toUpperCase();
        out.set(k, { ...x, costo: (out.get(k)?.costo ?? 0) + x.costo });
      }
    }
    // Lo que se quita (cantidad negativa) se resta; lo que quede en negativo no es un gasto.
    for (const [k, x] of out) if (!(x.costo > 1e-9)) out.delete(k);
    const suma = [...out.values()].reduce((t, x) => t + x.costo, 0);
    ok = ok && suma > 0 && item.costo > 0;
    if (ok) for (const x of out.values()) x.costo *= item.costo / suma;
    enCurso.delete(item.ref);
    memo.set(item.ref, ok ? out : null);
    return ok ? out : null;
  }

  return (ref) => {
    const item = porRef.get(ref);
    const m = item ? abrir(item) : null;
    return m ? [...m.values()].map((x) => ({ ...x, costo: r4(x.costo) })).filter((x) => x.costo > 0).sort((a, b) => b.costo - a.costo) : null;
  };
}

/**
 * Abre los productos de Atelier que lleva un producto de la cafetería (el pan del sánguche) en los insumos de Atelier,
 * a lo que cuestan de verdad y no al precio interno. `interno` = precio interno de una unidad.
 */
export function abrirAtelier(
  desglose: AporteInsumo[], interno: (ref: string) => number | null, atelier: (ref: string) => AporteInsumo[] | null,
): (AporteInsumo & { deAtelier: boolean })[] {
  return desglose.flatMap((x): (AporteInsumo & { deAtelier: boolean })[] => {
    const precio = x.sku ? interno(x.sku) : null;
    // ATR:12 es la receta REC:12 de Atelier vista desde las cafeterías (lib/recetas-cafeteria.ts).
    const partes = precio && precio > 0 ? atelier(x.sku!.replace(/^ATR:/, "REC:")) : null;
    return partes ? partes.map((p) => ({ ...p, costo: (p.costo * x.costo) / precio!, deAtelier: true })) : [{ ...x, deAtelier: false }];
  });
}
