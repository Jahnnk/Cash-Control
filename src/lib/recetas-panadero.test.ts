/**
 * Panes en % panadero (26-nov-2026): el caso de la focaccia V4 de la hoja de Luis.
 */
import { describe, it, expect } from "vitest";
import { aplicarPanadero, erroresPanadero, harinaBase, produccion, recetasDirectasParaProduccion, recetasParaProduccion, sumaPct } from "./recetas-panadero";
import { costoDeReceta, erroresDeReceta } from "./recetas";
import type { DetalleReceta } from "./costos-preparaciones";

const ing = (nombre: string, pct: number | null, unidad = "g", cantidad = 0) => ({ ref: nombre, nombre, unidad, cantidad, pct });

const focaccia = (pesoMasa: number): DetalleReceta => ({
  rendimiento: null, merma: 0, panadero: { pesoMasa, piezas: 4 },
  ingredientes: [
    ing("Harina Panadera", 96.1), ing("Harina Integral", 4), ing("Agua 1", 59.9, "ml"), ing("Agua 2", 8, "ml"),
    ing("Sal de maras", 2), ing("Masa Madre", 15), ing("Aceite de Oliva", 7, "ml"), ing("Levadura Seca", 1.6),
  ],
});

describe("focaccia V4 en % panadero", () => {
  it("la harina base sale del peso: con 2,022 g da la de la hoja (1,043.75)", () => {
    expect(sumaPct(focaccia(2022))).toBeCloseTo(193.6, 5);
    expect(harinaBase(focaccia(2020.7))!).toBeCloseTo(1043.75, 1);
  });

  it("con 1,520 g los insumos suman 1,520 g (la hoja seguía en 2,022)", () => {
    const d = aplicarPanadero(focaccia(1520));
    const g = Object.fromEntries(d.ingredientes.map((i) => [i.nombre, i.cantidad]));
    expect(g["Harina Panadera"]).toBeCloseTo(754.5, 0);
    expect(g["Agua 1"]).toBeCloseTo(470.29, 1);
    expect(d.ingredientes.reduce((s, i) => s + i.cantidad, 0)).toBeCloseTo(1520, 0);
  });

  it("2 bandejas = el doble; lo que no lleva % va fijo por bandeja", () => {
    const d = focaccia(1520);
    d.ingredientes.push(ing("Bolsa", null, "und", 4));
    const p = produccion(d, 2);
    expect(p.masa).toBe(3040);
    expect(p.lineas.find((l) => l.nombre === "Bolsa")!.cantidad).toBe(8);
    expect(p.lineas.find((l) => l.nombre === "Harina Panadera")!.cantidad).toBeCloseTo(1509, 0);
  });

  it("el costo por kg usa los gramos calculados", () => {
    const d = aplicarPanadero(focaccia(1520));
    const c = costoDeReceta("preparacion", d, () => ({ unidad: "kg", costo: 2 }));
    expect(c.kilos).toBeCloseTo(1.52, 2);
    expect(c.costo!).toBeCloseTo(2, 5);
  });

  it("avisa si falta el peso o los %", () => {
    expect(erroresPanadero({ rendimiento: null, merma: 0, panadero: { pesoMasa: 0, piezas: null }, ingredientes: [ing("Harina", null)] }))
      .toEqual(["Pon el peso de masa de una bandeja (en gramos).", "Pon el % de cada insumo de la masa (la harina es 100%)."]);
    expect(erroresDeReceta({ nombre: "Masa", tipo: "preparacion", detalle: aplicarPanadero(focaccia(1520)) })).toEqual([]);
  });
});

describe("lo que lee Producción", () => {
  it("solo recetas conectadas; la masa con su insumo de Producción y la harina base", () => {
    const d = focaccia(1520);
    d.panadero!.produccion = 4;
    d.ingredientes = d.ingredientes.map((i, k) => ({ ...i, prod: k + 1 }));
    d.ingredientes.push(ing("Bolsa", null, "und", 4));
    const r = recetasParaProduccion([
      { id: 10, nombre: "Masa de Focaccia V4", detalle: d, por: "jahnn", el: "2026-11-26" },
      { id: 11, nombre: "Sin conectar", detalle: focaccia(1520), por: null, el: "2026-11-26" },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ ref: "REC:10", produccion: 4, pesoMasa: 1520, harinaBase: 785.12 });
    expect(r[0].lineas).toHaveLength(8);
    expect(r[0].lineas[2]).toEqual({ prod: 3, nombre: "Agua 1", pct: 59.9 });
  });

  it("una masa conectada con dos recetas de Producción sale dos veces", () => {
    const d = focaccia(105);
    d.panadero!.produccion = [5, 6];
    const r = recetasParaProduccion([{ id: 12, nombre: "Masa de Hamburguesa", detalle: d, por: null, el: "x" }]);
    expect(r.map((x) => x.produccion)).toEqual([5, 6]);
  });
});

describe("recetas en gramos conectadas con Producción (croissant, 21-dic-2026)", () => {
  const fila = (id: number, nombre: string, tipo: string, detalle: DetalleReceta) => ({ id, nombre, tipo, detalle, por: "jahnn", el: "2026-12-21" });
  it("el producto se reparte por su rendimiento; la preparación va tal cual; kg pasa a g", () => {
    const out = recetasDirectasParaProduccion([
      fila(193, "Croissant Clásico", "producto", { rendimiento: 8, merma: 0, produccion: 77, ingredientes: [
        { ref: "REC:189", nombre: "Masa Croissant", unidad: "g", cantidad: 880, prod: 401 },
        { ref: "REC:191", nombre: "Empaste Croissant", unidad: "kg", cantidad: 0.25, prod: 402 },
      ] }),
      fila(191, "Empaste Croissant", "preparacion", { rendimiento: null, merma: 0, produccion: 78, ingredientes: [
        { ref: "AC006", nombre: "Mantequilla para laminado", unidad: "g", cantidad: 225, prod: 300 },
        { ref: "HR010", nombre: "Harina Pastelera Premium", unidad: "g", cantidad: 25 },
      ] }),
      fila(5, "Sin conectar", "producto", { rendimiento: 10, merma: 0, ingredientes: [] }),
    ]);
    expect(out.map((r) => r.produccion)).toEqual([77, 78]);
    expect(out[0].porUnidad).toBe(8);
    expect(out[0].lineas).toEqual([
      { prod: 401, nombre: "Masa Croissant", cantidad: 110 },
      { prod: 402, nombre: "Empaste Croissant", cantidad: 31.25 },
    ]);
    expect(out[1].porUnidad).toBe(1);
    expect(out[1].lineas[1]).toEqual({ prod: null, nombre: "Harina Pastelera Premium", cantidad: 25 });
  });
});

describe("empanadas: el relleno se abre en sus insumos (21-dic-2026)", () => {
  const fila = (id: number, nombre: string, tipo: string, detalle: DetalleReceta) => ({ id, nombre, tipo, detalle, por: null, el: "2026-12-21" });
  it("la empanada lleva la masa (con pareja) y el relleno abierto, por empanada", () => {
    const out = recetasDirectasParaProduccion([
      fila(170, "Empanada Mixta", "producto", { rendimiento: 18, merma: 0, produccion: 38, ingredientes: [
        { ref: "SUB:masa", nombre: "Masa de Empanada", unidad: "g", cantidad: 1428.12, prod: 312 },
        { ref: "REC:169", nombre: "Relleno Mixta", unidad: "g", cantidad: 900 },
      ] }),
      fila(169, "Relleno Mixta", "preparacion", { rendimiento: null, merma: 0, ingredientes: [
        { ref: "LC014", nombre: "Leche", unidad: "l", cantidad: 0.3, prod: 180 },
        { ref: "QS004", nombre: "Queso", unidad: "kg", cantidad: 0.3, prod: 34 },
      ] }),
    ]);
    expect(out).toHaveLength(1);
    // 900 g de un relleno que pesa 600 g: ×1.5; ÷ 18 empanadas
    expect(out[0].lineas).toEqual([
      { prod: 312, nombre: "Masa de Empanada", cantidad: 79.34 },
      { prod: 180, nombre: "Leche", cantidad: 25 },
      { prod: 34, nombre: "Queso", cantidad: 25 },
    ]);
  });

  it("el mismo insumo en dos usos viaja en dos líneas, con su uso y su cucharadita (22-dic-2026)", () => {
    const fila = (id: number, nombre: string, tipo: string, detalle: DetalleReceta) => ({ id, nombre, tipo, detalle, por: null, el: "2026-12-22" });
    const out = recetasDirectasParaProduccion([
      fila(172, "Empanada de Ají", "producto", { rendimiento: 18, merma: 0, produccion: 39, ingredientes: [
        { ref: "REC:171", nombre: "Relleno", unidad: "g", cantidad: 34.52 },
      ] }),
      fila(171, "Relleno", "preparacion", { rendimiento: null, merma: 0, ingredientes: [
        { ref: "ES006", nombre: "Ajo molido", unidad: "g", cantidad: 2.7778, prod: 62, uso: " sartén ", cdta: 3.0864 },
        { ref: "ES006", nombre: "Ajo molido", unidad: "g", cantidad: 2.2222, prod: 62, uso: "olla", cdta: 3.0864 },
        { ref: "AC003", nombre: "Aceite Vegetal", unidad: "ml", cantidad: 11.88, prod: 53, uso: "sartén" },
        { ref: "AC003", nombre: "Aceite Vegetal", unidad: "ml", cantidad: 17.64, prod: 53 },
      ] }),
    ]);
    expect(out[0].lineas).toEqual([
      { prod: 62, nombre: "Ajo molido", cantidad: 0.1543, uso: "sartén", cdta: 3.0864 },
      { prod: 62, nombre: "Ajo molido", cantidad: 0.1235, uso: "olla", cdta: 3.0864 },
      { prod: 53, nombre: "Aceite Vegetal", cantidad: 0.66, uso: "sartén" },
      { prod: 53, nombre: "Aceite Vegetal", cantidad: 0.98 },
    ]);
  });
});
