import { describe, expect, it } from "vitest";
import { parteDeAtelier } from "./recetas-cafeteria";

describe("parteDeAtelier", () => {
  const lista: Record<string, { unidad: "und" | "kg"; costo: number }> = { "AT-1": { unidad: "und", costo: 3 }, "ATR:9": { unidad: "kg", costo: 10 }, X1: { unidad: "kg", costo: 10 } };
  const parte = (ings: [string | null, number, string][]) => parteDeAtelier({ merma: 0, rendimiento: 1, ingredientes: ings.map(([ref, cantidad, unidad]) => ({ ref, nombre: "x", cantidad, unidad })) }, (r) => lista[r]);
  it("lo de Atelier sobre el total de la receta", () => {
    expect(parte([["AT-1", 1, "und"], ["X1", 100, "g"]])).toBeCloseTo(0.75);
  });
  it("lo que Atelier entrega por peso es un ingrediente: no cuenta", () => {
    expect(parte([["ATR:9", 100, "g"], ["X1", 100, "g"]])).toBe(0);
    expect(parte([["AT-1", 1, "und"], ["ATR:9", 100, "g"]])).toBeCloseTo(0.75);
  });
  it("sin nada de Atelier o sin precios, 0", () => {
    expect(parte([["X1", 100, "g"], [null, 1, "und"]])).toBe(0);
    expect(parte([])).toBe(0);
  });
});
