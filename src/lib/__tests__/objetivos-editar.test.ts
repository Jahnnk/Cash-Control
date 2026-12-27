import { describe, expect, it } from "vitest";
import { cambiosDelMes, leerNumero, textoDe } from "@/lib/objetivos-editar";

// Cifras inventadas.
const guardado = { venta: 9_000.5, meta: 10_000, ebitda: 5.94, margen: null };
const igual = { venta: "9000.50", meta: "10000.00", ebitda: "5.9", margen: "" };

describe("formulario «Editar» de un mes", () => {
  it("sin tocar nada no hay cambios, aunque lo guardado tenga más decimales", () => {
    expect(cambiosDelMes(guardado, igual)).toEqual({ cambios: [], errores: [] });
  });
  it("muestra solo lo que cambió, con el valor anterior y el nuevo", () => {
    expect(cambiosDelMes(guardado, { ...igual, meta: "12,500.50", margen: "61.2%" }).cambios).toEqual([
      { campo: "meta", antes: 10_000, ahora: 12_500.5 }, { campo: "margen", antes: null, ahora: 61.2 },
    ]);
  });
  it("volver al valor del sistema = quitar la cifra a mano", () => {
    expect(cambiosDelMes(guardado, { ...igual, venta: null }).cambios).toEqual([{ campo: "venta", antes: 9_000.5, ahora: null }]);
  });
  it("vacío, texto, cero o fuera de rango: no se guarda y dice por qué", () => {
    for (const meta of ["", "abc", "0", "-5"]) expect(cambiosDelMes(guardado, { ...igual, meta })).toMatchObject({ cambios: [], errores: [expect.stringContaining("mayor a cero")] });
    expect(cambiosDelMes(guardado, { ...igual, ebitda: "81" }).errores).toHaveLength(1);
    expect(cambiosDelMes(guardado, { ...igual, ebitda: "−2.5" }).cambios).toEqual([{ campo: "ebitda", antes: 5.94, ahora: -2.5 }]);
  });
  it("lee montos con S/, comas y signo menos", () => {
    expect([leerNumero("S/ 1,234.50"), leerNumero("−3.2%"), leerNumero(" "), leerNumero("1.2.3")]).toEqual([1234.5, -3.2, null, null]);
    expect(textoDe("meta", null)).toBe("");
  });
});
