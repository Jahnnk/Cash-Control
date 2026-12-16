import { describe, expect, it } from "vitest";
import { calcularNuevaCarta, filaNuevaCarta, leerPrecio, nivelDe, preciosPorNiveles, preciosSugeridos, resumenSalida, salidasSugeridas, sugerenciaSalida, type PartidaSede, type ProductoNuevaCarta } from "./nueva-carta";

// Datos de ejemplo (no son precios reales).
const prod = (p: Partial<ProductoNuevaCarta> = {}): ProductoNuevaCarta => ({
  ref: "CF-001", nombre: "Producto", seccion: "Sánguches", titulo: "Sánguches", precio: 10, costo: 4, metaPct: 30,
  unidades: { 2: 7, 3: 14 }, sugerido: null, ...p,
});
const sede = (p: Partial<PartidaSede> = {}): PartidaSede => ({
  businessId: 2, sede: "Fonavi", ventas: 10000, costosPct: 40, ebitdaPct: 10, metaPct: 20, metaMes: "2027-12", ...p,
});

describe("preciosSugeridos", () => {
  it("toma solo las sugerencias que suben", () => {
    expect(preciosSugeridos([prod({ sugerido: 11 }), prod({ ref: "B", sugerido: null }), prod({ ref: "C", sugerido: 9 })])).toEqual({ "CF-001": 11 });
  });
});

describe("filaNuevaCarta", () => {
  it("sin cambio no suma nada", () => {
    const f = filaNuevaCarta(prod(), {}, { insumosPct: 0, caidaPct: 0 });
    expect(f.cambia).toBe(false);
    expect(f.extraMes[2]).toBe(0);
    expect(f.fcHoy).toBe(40);
  });
  it("si se vende igual, el extra es la subida por las unidades del mes", () => {
    const f = filaNuevaCarta(prod(), { "CF-001": 11 }, { insumosPct: 0, caidaPct: 0 });
    // 7 por semana = 30 al mes; 14 por semana = 60 al mes
    expect(f.extraMes[2]).toBe(30);
    expect(f.extraMes[3]).toBe(60);
    expect(f.subidaPct).toBe(10);
    expect(f.quiebrePct).toBe(14.3);
  });
  it("con caída, resta lo que dejaban las ventas perdidas", () => {
    const f = filaNuevaCarta(prod(), { "CF-001": 11 }, { insumosPct: 0, caidaPct: 10 });
    // 30 × 0.9 × 1 − 30 × 0.1 × (10 − 4) = 27 − 18 = 9
    expect(f.extraMes[2]).toBe(9);
  });
  it("el escenario de insumos sube el % del precio nuevo", () => {
    const f = filaNuevaCarta(prod(), { "CF-001": 11 }, { insumosPct: 10, caidaPct: 0 });
    expect(f.fcNuevo).toBe(40);
    // margen: hoy 10 − 4 = 6; nuevo 11 − 4.4 = 6.6
    expect(f.margenHoy).toBe(6);
    expect(f.margenNuevo).toBe(6.6);
  });
});

describe("calcularNuevaCarta", () => {
  it("sube el EBITDA de la sede con el extra", () => {
    const { sedes } = calcularNuevaCarta([prod()], { "CF-001": 11 }, [sede()], { insumosPct: 0, caidaPct: 0 });
    // (1000 + 30) ÷ (10000 + 30) = 10.27%
    expect(sedes[0].extraMes).toBe(30);
    expect(sedes[0].ebitdaNuevo).toBe(10.3);
    expect(sedes[0].subidaPromedioPct).toBe(0.3);
  });
  it("el escenario de costos baja el EBITDA sin subir precios", () => {
    const { sedes } = calcularNuevaCarta([prod()], {}, [sede()], { insumosPct: 10, caidaPct: 0 });
    // costos 4,000 × 10% = 400 → (1000 − 400) ÷ 10000 = 6%
    expect(sedes[0].costoEscenarioMes).toBe(400);
    expect(sedes[0].ebitdaSinSubir).toBe(6);
    expect(sedes[0].subidaParaCubrirPct).toBe(4);
  });
});

describe("leerPrecio", () => {
  it("acepta coma o punto", () => {
    expect(leerPrecio("12,5")).toBe(12.5);
    expect(leerPrecio(" 19.9 ")).toBe(19.9);
    expect(leerPrecio("S/ 29")).toBe(29);
    expect(leerPrecio("abc")).toBeNull();
    expect(leerPrecio("0")).toBeNull();
  });
});

describe("subida por niveles", () => {
  it("cada producto cae en su nivel", () => {
    expect(nivelDe(prod({ sugerido: 11, veredicto: "subir" }))).toBe("sugerido");
    expect(nivelDe(prod({ veredicto: "mantener" }))).toBe("paso");
    expect(nivelDe(prod({ nombre: "Agua sin gas", veredicto: "mantener" }))).toBe("ancla");
    expect(nivelDe(prod({ veredicto: "costo" }))).toBe("receta");
    expect(nivelDe(prod({ veredicto: "sacar" }))).toBe("no-sube");
    expect(nivelDe(prod({ veredicto: "impulsar" }))).toBe("no-sube");
    // Un paso de S/ 0.50 sobre S/ 2.50 es +20%: demasiado para un paso.
    expect(nivelDe(prod({ precio: 2.5, veredicto: "cuidar" }))).toBe("no-sube");
  });
  it("arma los precios: sugerencia, un paso de carta o igual", () => {
    const precios = preciosPorNiveles([
      prod({ ref: "A", sugerido: 11, veredicto: "subir" }),
      prod({ ref: "B", precio: 8, veredicto: "mantener" }),
      prod({ ref: "C", precio: 15.9, veredicto: "cuidar" }),
      prod({ ref: "D", nombre: "Agua", veredicto: "mantener" }),
      prod({ ref: "E", veredicto: "costo" }),
    ]);
    expect(precios).toEqual({ A: 11, B: 8.5, C: 16.9 });
  });
});

describe("qué sale de la carta", () => {
  it("sugiere según el veredicto y lo que se vende", () => {
    expect(sugerenciaSalida(prod({ veredicto: "sacar" }))).toBe("sale");
    expect(sugerenciaSalida(prod({ veredicto: "sin-ventas", unidades: { 2: 0.1, 3: 0 } }))).toBe("sale");
    expect(sugerenciaSalida(prod({ veredicto: "sin-ventas", unidades: { 2: 0, 3: 0 } }))).toBe("byte");
    expect(sugerenciaSalida(prod({ veredicto: "costo", unidades: { 2: 0.5, 3: 0.5 } }))).toBe("sale");
    expect(sugerenciaSalida(prod({ veredicto: "costo", unidades: { 2: 3, 3: 3 } }))).toBeNull();
    expect(sugerenciaSalida(prod({ veredicto: "impulsar", unidades: { 2: 0.6, 3: 0.6 } }))).toBe("ultima");
    expect(sugerenciaSalida(prod({ veredicto: "impulsar", unidades: { 2: 0.2, 3: 0.1 } }))).toBe("sale");
    expect(sugerenciaSalida(prod({ veredicto: "prueba", unidades: { 2: 0.1, 3: 0 } }))).toBeNull();
    expect(sugerenciaSalida(prod({ veredicto: "sin-ventas", unidades: { 2: 0, 3: 0 }, titulo: "Adicionales (bebidas)" }))).toBeNull();
  });
  it("lista lo que sale y suma lo que vendía", () => {
    const ps = [prod({ ref: "A", veredicto: "sacar" }), prod({ ref: "B", veredicto: "mantener" })];
    expect(salidasSugeridas(ps)).toEqual(["A"]);
    const r = resumenSalida(ps, new Set(["A"]));
    expect(r.productos).toBe(1);
    // 7 por semana = 30 al mes × S/ 10 = 300 de venta; margen 30 × (10 − 4) = 180
    expect(r.porSede[2]).toEqual({ venta: 300, margen: 180, unidades: 30 });
  });
});
