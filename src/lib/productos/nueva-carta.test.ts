import { describe, expect, it } from "vitest";
import { calcularNuevaCarta, categoriasCarta, pasoCategoria, preciosPorCategoria, filaNuevaCarta, leerPrecio, nivelDe, preciosPorNiveles, preciosSugeridos, resumenSalida, salidasSugeridas, sugerenciaSalida, type PartidaSede, type ProductoNuevaCarta } from "./nueva-carta";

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

describe("subida por categoría", () => {
  // 7 por semana en cada sede = 60 al mes juntas.
  const pan = (p: Partial<ProductoNuevaCarta> = {}) => prod({ nombre: "Pan de molde", titulo: "PANES", precio: 5, costo: 1, veredicto: "cuidar", ...p });
  const postre = (p: Partial<ProductoNuevaCarta> = {}) => prod({ nombre: "Brownie", titulo: "POSTRES", precio: 8, costo: 3, veredicto: "mantener", ...p });

  it("un paso de carta para lo que se vende bien; receta, sin ventas y pasos grandes no suben", () => {
    expect(pasoCategoria(pan())).toBe(5.5);
    expect(pasoCategoria(pan({ sugerido: 6 }))).toBe(6);
    expect(pasoCategoria(prod({ nombre: "Galleta", precio: 2.5, veredicto: "cuidar" }))).toBeNull(); // 3.00 = +20%
    expect(pasoCategoria(pan({ veredicto: "costo" }))).toBeNull();
    expect(pasoCategoria(pan({ unidades: { 2: 0, 3: 0 } }))).toBeNull();
  });

  it("la sugerencia cubre el alza de insumos y la brecha con la meta, con tope 8%", () => {
    const cats = categoriasCarta([pan(), postre({ costo: 4 })], 10);
    const p = cats.find((c) => c.categoria === "PANES")!;
    const d = cats.find((c) => c.categoria === "POSTRES")!;
    // Pan: insumos 20%, meta 30 → solo cubre: 10% × 20% = 2%.
    expect(p.insumosPct).toBe(20);
    expect(p.sugeridoPct).toBe(2);
    // Postre: insumos 50% → 55% con el alza, meta 30 → tope 8%.
    expect(d.sugeridoPct).toBe(8);
    expect(p.pesoPct + d.pesoPct).toBeCloseTo(100, 0);
  });

  it("como hoy y bajo la meta, la sugerencia es 0", () => {
    expect(categoriasCarta([pan()], 0)[0].sugeridoPct).toBe(0);
  });

  it("elige qué productos suben hasta acercarse a la meta de la categoría", () => {
    const ps = [
      postre({ ref: "A", precio: 10, costo: 4 }), postre({ ref: "B", precio: 10, costo: 3 }),
      postre({ ref: "C", precio: 10, costo: 2 }), postre({ ref: "D", precio: 10, costo: 2 }),
    ];
    // Un paso = S/ 1 en S/ 10 = 10%; un producto de cuatro iguales = 2.5% de la categoría.
    const { precios, resultado } = preciosPorCategoria(ps, { POSTRES: 5 });
    expect(Object.keys(precios).sort()).toEqual(["A", "B"]); // primero los que más pasan su meta de insumos
    expect(resultado[0]).toMatchObject({ suben: 2, logradoPct: 5 });
  });

  it("las anclas suben solo si con el resto no se llega", () => {
    const otros = [prod({ ref: "P", nombre: "Agua mineral", titulo: "BEBIDAS", precio: 10, costo: 1, veredicto: "cuidar" }), prod({ ref: "S", nombre: "Limonada", titulo: "BEBIDAS", precio: 10, costo: 1, veredicto: "cuidar" })];
    expect(Object.keys(preciosPorCategoria(otros, { BEBIDAS: 5 }).precios)).toEqual(["S"]);
    expect(Object.keys(preciosPorCategoria(otros, { BEBIDAS: 10 }).precios).sort()).toEqual(["P", "S"]);
  });

  it("la categoría es la sección de la carta y los adicionales no entran", () => {
    const cats = categoriasCarta([pan(), prod({ nombre: "Fresa", titulo: "JUGOS" }), prod({ nombre: "Leche de almendras", titulo: "ADICIONALES (BEBIDAS)" })], 0);
    expect(cats.map((c) => c.categoria)).toEqual(["PANES", "JUGOS"]);
  });

  it("meta 0 o sin meta: nada sube", () => {
    const { precios, resultado } = preciosPorCategoria([pan(), postre()], { PANES: 0 });
    expect(precios).toEqual({});
    expect(resultado.every((r) => r.suben === 0)).toBe(true);
  });
});
