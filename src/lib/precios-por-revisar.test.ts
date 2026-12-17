import { describe, expect, it } from "vitest";
import { mediana, precioTipico, preciosPorRevisar, type CompraReal, type InsumoParaRevisar } from "./precios-por-revisar";

// Datos de ejemplo (no son precios reales).
const fruta = (p: Partial<InsumoParaRevisar> = {}): InsumoParaRevisar => ({
  origen: "Cafetería", sku: "FR001", nombre: "Fruta", unidad: "kg", categoria: "Frutas y Verduras", precio: 3.5, gastoMes: 300, ...p,
});
const compra = (fecha: string, precio: number, p: Partial<CompraReal> = {}): CompraReal => ({ origen: "Cafetería", sku: "FR001", fecha, precio, proveedor: "Mercado", ...p });
const HOY = "2026-03-31";

describe("precio típico", () => {
  it("la mediana no se mueve con un pico", () => {
    expect(mediana([3.5, 7, 3.5, 3.5])).toBe(3.5);
    expect(mediana([4, 5])).toBe(4.5);
  });
  it("lo fresco pide 2 compras en días distintos dentro de 4 semanas", () => {
    expect(precioTipico([{ fecha: "2026-03-20", precio: 4 }], HOY, "fresco")).toBeNull();
    expect(precioTipico([{ fecha: "2026-03-20", precio: 4 }, { fecha: "2026-03-20", precio: 4 }], HOY, "fresco")).toBeNull();
    expect(precioTipico([{ fecha: "2026-03-10", precio: 4 }, { fecha: "2026-03-20", precio: 4 }], HOY, "fresco")).toBe(4);
    // Fuera de la ventana no cuenta.
    expect(precioTipico([{ fecha: "2026-02-01", precio: 9 }, { fecha: "2026-03-10", precio: 4 }, { fecha: "2026-03-20", precio: 4 }], HOY, "fresco")).toBe(4);
  });
  it("lo estable sirve con una compra en 60 días", () => {
    expect(precioTipico([{ fecha: "2026-02-15", precio: 8 }], HOY, "estable")).toBe(8);
  });
});

describe("precios por revisar", () => {
  it("el pico de una semana no avisa", () => {
    const cs = [compra("2026-03-06", 3.5), compra("2026-03-13", 7), compra("2026-03-20", 3.5), compra("2026-03-27", 3.5)];
    expect(preciosPorRevisar([fruta()], cs, HOY).lista).toHaveLength(0);
  });
  it("el precio que sube y se queda avisa, con lo que mueve al mes", () => {
    const cs = [compra("2026-03-06", 4), compra("2026-03-13", 4), compra("2026-03-20", 4), compra("2026-03-27", 4)];
    const r = preciosPorRevisar([fruta()], cs, HOY).lista;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tipico: 4, diferenciaPct: 14.3, tipo: "fresco" });
    // 300 al mes × (4 ÷ 3.5 − 1) = 42.86
    expect(r[0].impactoMes).toBe(42.86);
    expect(r[0].compras[0].fecha).toBe("2026-03-27");
  });
  it("lo fresco tiene 10% de margen y lo estable 5%", () => {
    const cs = [compra("2026-03-10", 3.8), compra("2026-03-20", 3.8)]; // +8.6%
    expect(preciosPorRevisar([fruta()], cs, HOY).lista).toHaveLength(0);
    const aceite = fruta({ sku: "AC001", categoria: "Aceites y Grasas" });
    expect(preciosPorRevisar([aceite], [compra("2026-03-10", 3.8, { sku: "AC001" })], HOY).lista).toHaveLength(1);
  });
  it("no avisa si mueve menos de S/ 20 al mes", () => {
    const cs = [compra("2026-03-10", 7), compra("2026-03-20", 7)];
    expect(preciosPorRevisar([fruta({ gastoMes: 10 })], cs, HOY).lista).toHaveLength(0);
  });
  it("avisa también si se compra más barato", () => {
    const cs = [compra("2026-03-10", 2.5), compra("2026-03-20", 2.5)];
    expect(preciosPorRevisar([fruta()], cs, HOY).lista[0]).toMatchObject({ diferenciaPct: -28.6 });
  });
  it("«Es temporal» lo aparta hasta su fecha", () => {
    const cs = [compra("2026-03-10", 5), compra("2026-03-20", 5)];
    const t = { "Cafetería|FR001": { hasta: "2026-04-15", precio: 5, por: "Jahnn" } };
    const r = preciosPorRevisar([fruta()], cs, HOY, t);
    expect(r.lista).toHaveLength(0);
    expect(r.temporales[0]).toMatchObject({ hasta: "2026-04-15" });
    expect(preciosPorRevisar([fruta()], cs, "2026-04-16", t).lista).toHaveLength(0); // la compra del 10-mar ya salió de la ventana
    expect(preciosPorRevisar([fruta()], [...cs, compra("2026-04-10", 5)], "2026-04-16", t).lista).toHaveLength(1);
  });
});
