import { describe, expect, it } from "vitest";
import type { CostoPreparacion } from "@/lib/costos-preparaciones";
import { abrirAtelier, desglosador } from "./desglose-recetas";

const insumo = (ref: string, costo: number, unidad: CostoPreparacion["unidad"] = "kg"): CostoPreparacion => ({ ref, tipo: "insumo", nombre: ref, categoria: null, unidad, costo });
const receta = (ref: string, tipo: "producto" | "preparacion", costo: number, ings: [string, number, string][], rendimiento: number | null = 1, reemplaza: string | null = null): CostoPreparacion => ({
  ref, tipo, nombre: ref, categoria: null, unidad: tipo === "preparacion" ? "kg" : "und", costo, reemplaza,
  detalle: { merma: 0, rendimiento, ingredientes: ings.map(([r, cantidad, unidad]) => ({ ref: r, nombre: r, cantidad, unidad })) },
});

describe("desglosador", () => {
  const lista = [
    insumo("A1", 10), insumo("B1", 20), { ...insumo("AT-1", 4, "und"), tipo: "producto" as const },
    receta("REC:1", "preparacion", 15, [["A1", 500, "g"], ["B1", 500, "g"]], null),
    receta("REC:2", "producto", 6.5, [["AT-1", 1, "und"], ["REC:1", 100, "g"], ["A1", 100, "g"]], 1, "CF-1"),
    receta("REC:3", "producto", 1, [["NOEXISTE", 1, "und"]]),
    receta("REC:4", "producto", 1, [["B1", 100, "g"], ["A1", -100, "g"]]),
  ];
  const d = desglosador(lista);
  it("abre la sub-receta, junta el insumo repetido y suma el costo", () => {
    expect(d("CF-1")).toEqual([{ sku: "AT-1", nombre: "AT-1", costo: 4 }, { sku: "A1", nombre: "A1", costo: 1.5 }, { sku: "B1", nombre: "B1", costo: 1 }]);
  });
  it("un insumo que es una sub-receta con el mismo nombre y costo se abre; con otro costo, no", () => {
    const con = (costo: number) => desglosador([
      insumo("P1", 12), { ...insumo("X1", costo), nombre: "Pollo sancochado (bolsa 50 g)" },
      { ...receta("REC:8", "preparacion", 18, [["P1", 1, "kg"]], null), nombre: "Pollo sancochado" },
      receta("REC:9", "producto", costo / 10, [["X1", 100, "g"]]),
    ])("REC:9");
    expect(con(18)).toEqual([{ sku: "P1", nombre: "P1", costo: 1.8 }]);
    expect(con(15)).toEqual([{ sku: "X1", nombre: "Pollo sancochado (bolsa 50 g)", costo: 1.5 }]);
  });
  it("sin receta o con un ingrediente sin precio: null", () => {
    expect(d("A1")).toBeNull();
    expect(d("REC:3")).toBeNull();
  });
  it("lo que se quita no es gasto y la suma sigue siendo el costo", () => {
    expect(d("REC:4")).toEqual([{ sku: "B1", nombre: "B1", costo: 1 }]);
  });
  it("el pan de Atelier se abre a su costo, no al precio interno", () => {
    const atelier = (ref: string) => (ref === "AT-1" ? [{ sku: "H1", nombre: "Harina", costo: 2 }] : null);
    expect(abrirAtelier([{ sku: "AT-1", nombre: "Pan", costo: 8 }, { sku: "A1", nombre: "A1", costo: 1 }], (r) => (r === "AT-1" ? 4 : null), atelier))
      .toEqual([{ sku: "H1", nombre: "Harina", costo: 4, deAtelier: true }, { sku: "A1", nombre: "A1", costo: 1, deAtelier: false }]);
  });
});
