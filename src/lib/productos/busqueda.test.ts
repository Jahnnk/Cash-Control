import { describe, expect, it } from "vitest";
import { buscador } from "./busqueda";
import { buscarEnHistorial, type ProductoHistorial } from "./historial-producto";

describe("buscador", () => {
  it("encuentra por la sección aunque el nombre no lo diga", () => {
    expect(buscador("croissant")("Atún & Palta", "Croissants Artesanales")).toBe(true);
    expect(buscador("atún croissant")("Atún & Palta", "Croissants Artesanales")).toBe(true);
    expect(buscador("croissant")("Atún & Palta", "Sánguches")).toBe(false);
  });
  it("plural, singular, tildes y letras dobles", () => {
    expect(buscador("croissants")("Croissant Simple")).toBe(true);
    expect(buscador("croisant")("Croissant Simple")).toBe(true);
    expect(buscador("panes")("Pan de Prueba")).toBe(true);
    expect(buscador("cafes")("Café Frío")).toBe(true);
  });
  it("sin texto todo coincide y un campo vacío no rompe", () => {
    expect(buscador("  ")("X")).toBe(true);
    expect(buscador("x")("X", null, undefined)).toBe(true);
  });
});

describe("buscarEnHistorial con secciones", () => {
  const p = (nombre: string): ProductoHistorial => ({ clave: nombre.toUpperCase(), nombre, eliminado: false, ventas: {} });
  it("primero los del nombre, luego los de la sección", () => {
    const r = buscarEnHistorial([p("Atún & Palta"), p("Croissant Simple"), p("Torta")], "croissants", 8, new Map([["ATÚN & PALTA", "Croissants Artesanales"]]));
    expect(r.map((x) => x.nombre)).toEqual(["Croissant Simple", "Atún & Palta"]);
  });
});
