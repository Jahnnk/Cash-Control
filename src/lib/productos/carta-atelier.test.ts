import { describe, expect, it } from "vitest";
import { armarCartaAtelier } from "./carta-atelier";
import type { CostoPreparacion } from "@/lib/costos-preparaciones";

// Datos inventados (el repo es público).
const item = (ref: string, nombre: string, costo: number, extra: Partial<CostoPreparacion> = {}): CostoPreparacion =>
  ({ ref, tipo: "producto", nombre, categoria: "PANADERÍA", unidad: "und", costo, ...extra });

describe("armarCartaAtelier", () => {
  it("arma los tres precios con su margen contra la meta", () => {
    const [p] = armarCartaAtelier([item("AT-1", "Pan A", 2)], new Set(), { "AT-1": { interno: 5, b2b: 10, carta: 9 } });
    expect(p.cafeterias).toMatchObject({ precio: 5, margen: 0.6, enMeta: true });
    expect(p.b2b).toMatchObject({ precio: 10, margen: 0.8, enMeta: true, deByte: null });
    expect(p.publico).toBe(9);
  });

  it("el precio B2B de Byte manda y la receta del sistema hereda los precios del Excel que reemplaza", () => {
    const [p] = armarCartaAtelier([item("REC:9", "Pan B", 4, { origen: "sistema", recetaId: 9, reemplaza: "AT-2" })], new Set(),
      { "AT-2": { interno: 8, b2b: 20 }, "REC:9": { b2bByte: { precio: 12, mes: "2026-11" } } });
    expect(p.cafeterias?.precio).toBe(8);
    expect(p.b2b).toMatchObject({ precio: 12, deByte: "2026-11", enMeta: false });
  });

  it("deja fuera insumos, sub-recetas y archivados; un producto sin precios sigue en la lista", () => {
    const l = armarCartaAtelier([item("AT-3", "Pan C", 1), item("AT-4", "Masa", 1, { tipo: "preparacion" }), item("AT-5", "Viejo", 1)], new Set(["AT-5"]), {});
    expect(l.map((x) => x.ref)).toEqual(["AT-3"]);
    expect(l[0]).toMatchObject({ cafeterias: null, b2b: null, publico: null });
  });
});
