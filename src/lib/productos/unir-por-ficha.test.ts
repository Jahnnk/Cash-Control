import { describe, expect, it } from "vitest";
import { unirPorFicha } from "./unir-por-ficha";
import type { ProductoMatriz } from "./matriz-carta";

// Nombres inventados (el repo es público).
const sede = (businessId: number, unidadesSemana: number) =>
  ({ businessId, sede: businessId === 2 ? "Fonavi" : "Centro", estado: "estable", unidadesDia: unidadesSemana / 7, unidadesSemana, ventaDia: 0, precio: 10, costo: 5, gananciaDia: 0, prueba: null, serie: [] }) as unknown as ProductoMatriz["sedes"][number];
const prod = (clave: string, sedes: ProductoMatriz["sedes"]): ProductoMatriz => ({ clave, nombre: clave.toUpperCase(), familia: "Postres" as ProductoMatriz["familia"], lanzamiento: null, sedes });
const refs: Record<string, string> = { "torta porcion": "CF-1", torta: "CF-1", "torta promo": "CF-1", otro: "CF-2" };

describe("unirPorFicha", () => {
  it("junta el nombre de cada sede en una sola fila", () => {
    const m = unirPorFicha([prod("torta porcion", [sede(2, 25)]), prod("torta", [sede(3, 20)]), prod("otro", [sede(2, 5), sede(3, 4)])], (p) => refs[p.clave]);
    expect(m).toHaveLength(2);
    const t = m.find((p) => p.clave === "torta porcion")!;
    expect(t.sedes.map((s) => [s.businessId, s.unidadesSemana])).toEqual([[2, 25], [3, 20]]);
  });

  it("si una sede tiene dos nombres, el más vendido entra y el otro sigue aparte", () => {
    const m = unirPorFicha([prod("torta porcion", [sede(2, 25)]), prod("torta promo", [sede(2, 2)]), prod("torta", [sede(3, 20)])], (p) => refs[p.clave]);
    expect(m.map((p) => p.clave).sort()).toEqual(["torta porcion", "torta promo"]);
    expect(m.find((p) => p.clave === "torta porcion")!.sedes).toHaveLength(2);
  });

  it("un mismo nombre en las dos sedes no cambia", () => {
    const lista = [prod("otro", [sede(2, 5), sede(3, 4)]), prod("torta promo", [sede(2, 1)])];
    expect(unirPorFicha(lista, (p) => (p.clave === "otro" ? "CF-2" : "CF-2"))).toEqual(lista);
  });
});
