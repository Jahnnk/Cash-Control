/** Cotizador de grupos: la prueba principal y sus variantes, con precios y costos INVENTADOS (el repo es público). */
import { describe, expect, it } from "vitest";
import { calcular, impuestoIncluido, listaCocina, quedaReal, textoDescuento, validarElecciones, type ParteCalculo } from "../calculo";
import { CONFIG_INICIAL, validarConfig } from "../config";
import { tasaEn, textoTasa, validarTasa } from "@/lib/tasa-impuesto";

const TASAS = [{ desde: "2026-01-01", tasa: 0.105 }, { desde: "2027-01-01", tasa: 0.15 }];
const op = (ref: string, precio: number, costo: number | null) => ({ ref, nombre: ref, precio, costo });
const COMBO: ParteCalculo[] = [
  { nombre: "Principal", unidades: 1, opciones: [op("P1", 18, 5.5)] },
  { nombre: "Bebida", unidades: 1, opciones: [op("B1", 6, 1), op("B2", 9, 4), ...Array.from({ length: 12 }, (_, i) => op(`B${i + 3}`, 7, 2 + i / 10))] },
  { nombre: "Postre", unidades: 1, opciones: [op("D1", 9, 5), op("D2", 9, 6)] },
];
const con = (personas: number, tasa = 0.105, x: { precio?: number; partes?: ParteCalculo[] } = {}) =>
  calcular({ partes: x.partes ?? COMBO, personas, tasa, tramos: CONFIG_INICIAL.tramos, margenMinimo: 40, precio: x.precio });

describe("prueba principal (15 personas, 10.5%)", () => {
  const r = con(15);
  it("combinaciones y rangos", () => {
    expect(r.combinaciones).toBe(28);
    expect([r.regularMin, r.regularMax]).toEqual([33, 36]);
    expect([r.interno!.costoMin, r.interno!.costoMax]).toEqual([11.5, 15.5]);
  });
  it("sugerido, mínimo y total", () => {
    expect(r.sugerido).toBe(30); // 33 × 0.90 = 29.7
    expect(r.minimo).toBe(29); // 15.5 ÷ 0.60 × 1.105 = 28.55
    expect(r.total).toBe(450);
  });
  it("lo que queda, en el peor y el mejor caso", () => {
    expect([r.interno!.quedaGrupoMin, r.interno!.quedaGrupoMax]).toEqual([174.74, 234.74]);
    expect(r.interno!.margenMin).toBe(42.91);
  });
});

describe("con 15% de impuesto", () => {
  it("el mínimo sube con la tasa", () => {
    const r = con(15, 0.15);
    expect([r.sugerido, r.minimo]).toEqual([30, 30]);
  });
  it("31 personas: el 20% daría 26, manda el mínimo", () => {
    const r = con(31, 0.15);
    expect([r.sugerido, r.minimo, r.limitado]).toEqual([30, 30, true]);
    expect(textoDescuento(r)).toBe("9.1% (el máximo era 20%)");
  });
});

describe("cambio de tramo y regla del total", () => {
  const barato: ParteCalculo[] = [{ nombre: "Combo", unidades: 1, opciones: [op("X", 100, 10)] }];
  const p = (n: number) => con(n, 0.105, { partes: barato });
  it("cambia el descuento máximo en 10, 20 y 31", () => {
    expect([9, 10, 19, 20, 30, 31].map((n) => p(n).descuentoMax)).toEqual([0, 10, 10, 15, 15, 20]);
  });
  it("9→10, 19→20 y 30→31 nunca bajan el total", () => {
    for (const [a, b] of [[9, 10], [19, 20], [30, 31]]) expect(p(b).total, `${a}→${b}`).toBeGreaterThanOrEqual(p(a).total);
    expect(p(30).sugerido).toBe(85);
    expect(p(31).sugerido).toBe(83); // 80 × 31 = 2,480 < 85 × 30 = 2,550 → sube a 83
  });
  it("vale para todo el tramo, no solo para su primer número, y el mínimo la respeta", () => {
    for (let n = 31; n <= 80; n++) expect(p(n).total).toBeGreaterThanOrEqual(p(30).total);
    expect([p(31).minimo, p(31).minimoPorTramo]).toEqual([83, true]);
    expect([p(60).sugerido, p(60).minimoPorTramo]).toEqual([80, true]);
  });
});

describe("casos especiales", () => {
  it("un producto sin costo no vale cero: sin mínimo ni margen", () => {
    for (const costo of [null, 0]) {
      const r = con(15, 0.105, { partes: [...COMBO, { nombre: "Extra", unidades: 1, opciones: [op("SIN", 5, costo)] }] });
      expect(r.sinCosto).toEqual(["SIN"]);
      expect([r.minimo, r.interno]).toEqual([null, null]);
      expect(r.sugerido).toBe(34);
    }
  });
  it("si el mínimo supera el precio regular, no permite descuento", () => {
    const r = con(15, 0.105, { partes: [{ nombre: "Caro", unidades: 1, opciones: [op("C", 10, 9)] }] });
    expect([r.noPermiteDescuento, r.sugerido, r.descuentoAplicado]).toEqual([true, 17, 0]);
  });
  it("unidades por persona multiplican precio y costo", () => {
    const r = con(5, 0.105, { partes: [{ nombre: "Galleta", unidades: 3, opciones: [op("G", 4, 1.1)] }] });
    expect([r.regularMin, r.interno!.costoMax]).toEqual([12, 3.3]);
  });
  it("redondeo exacto: 35 × 0.90 = 31.5 sube a 32", () => {
    expect(con(15, 0.105, { partes: [{ nombre: "X", unidades: 1, opciones: [op("X", 35, 1)] }] }).sugerido).toBe(32);
  });
  it("un precio escrito manda sobre el sugerido en total y ganancia", () => {
    const r = con(15, 0.105, { precio: 29 });
    expect([r.precio, r.total, r.sugerido]).toEqual([29, 435, 30]);
    expect(textoDescuento(r)).toBe("12.1% (el máximo era 10%)");
  });
});

describe("al aceptar", () => {
  const dos = [COMBO[0], { nombre: "Postre", unidades: 2, opciones: [op("D1", 9, 5), op("P1", 18, 5.5)] }];
  it("cada parte suma las personas", () => {
    expect(validarElecciones(dos, [{ P1: 10 }, { D1: 6, P1: 4 }], 10)).toBeNull();
    expect(validarElecciones(dos, [{ P1: 10 }, { D1: 6, P1: 3 }], 10)).toMatch(/suma 9/);
    expect(validarElecciones(dos, [{ P1: 10 }, { D1: 11, P1: -1 }], 10)).toMatch(/enteros/);
    expect(validarElecciones(dos, [{ P1: 10 }, { OTRO: 10 }], 10)).toMatch(/no es de/);
    expect(validarElecciones(dos, [{ P1: 10 }], 10)).toMatch(/Faltan/);
  });
  it("la lista de cocina multiplica por unidades y junta repetidos", () => {
    expect(listaCocina(dos, [{ P1: 10 }, { D1: 6, P1: 4 }]).map((l) => [l.ref, l.cantidad])).toEqual([["P1", 18], ["D1", 12]]);
  });
  it("lo que queda de verdad usa las cantidades elegidas", () => {
    const q = quedaReal(dos, [{ P1: 10 }, { D1: 6, P1: 4 }], { P1: 5.5, D1: 5 }, 442, 0.105)!;
    expect([q.costo, q.queda, q.margen]).toEqual([159, 241, 60.25]); // 442 ÷ 1.105 = 400
    expect(quedaReal(dos, [{ P1: 10 }, { D1: 10 }], { P1: 5.5, D1: null }, 442, 0.105)).toBeNull();
  });
});

describe("tasa con fecha de vigencia", () => {
  it("rige la del día del evento", () => {
    expect([tasaEn(TASAS, "2026-12-31"), tasaEn(TASAS, "2027-01-01"), tasaEn(TASAS, "2025-12-31")]).toEqual([0.105, 0.15, null]);
    expect(textoTasa(0.105)).toBe("10.5%");
    expect(impuestoIncluido(442, 0.105)).toBe(42);
  });
  it("rechaza tasas y configuraciones imposibles", () => {
    expect(validarTasa({ desde: "2027-01-01", tasa: 15 })).toBeTruthy();
    expect(validarConfig(CONFIG_INICIAL)).toBeNull();
    expect(validarConfig({ ...CONFIG_INICIAL, margenMinimo: 100 })).toBeTruthy();
    expect(validarConfig({ ...CONFIG_INICIAL, tramos: [{ desde: 1, descuento: 0 }, { desde: 1, descuento: 5 }] })).toBeTruthy();
  });
});
