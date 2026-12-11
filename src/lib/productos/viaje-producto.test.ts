import { describe, expect, it } from "vitest";
import { armarViajes, type DatosViaje, simularFormato } from "./viaje-producto";
import type { CostoCarta } from "@/lib/productos/costos-carta";
import type { CostoPreparacion } from "@/lib/costos-preparaciones";
import type { RecetaSistema } from "@/lib/recetas";

// Datos inventados (el repo es público): una torta de Atelier que la cafetería vende entera y en 8 porciones.
const carta: CostoCarta[] = [
  { ref: "AT-1", nombre: "Torta X - Entera", nombreCarta: null, categoria: null, costo: 40, precio: 80, costoInsumos: 14, seccion: null },
  { ref: "CF-1", nombre: "Torta X - Entera", nombreCarta: null, categoria: null, costo: 0, precio: 80, seccion: "Postres" },
  { ref: "CF-2", nombre: "Torta X", nombreCarta: null, categoria: null, costo: 0, precio: 12, seccion: "Postres" },
  // Lo que Atelier hace y la cafetería vende tal cual.
  { ref: "AT-2", nombre: "Alfajor", nombreCarta: null, categoria: null, costo: 3, precio: 6, costoInsumos: 1, seccion: "Postres" },
  // Fuera de la carta: no viaja.
  { ref: "AT-3", nombre: "Galleta", nombreCarta: null, categoria: null, costo: 2, precio: 5, costoInsumos: 1, seccion: null },
  // Sánguche con pan de Atelier: lo de Atelier es poco, no es su viaje.
  { ref: "CF-3", nombre: "Sánguche", nombreCarta: null, categoria: null, costo: 0, precio: 18, seccion: "Sánguches" },
];
const item = (ref: string, costo: number, unidad: "und" | "kg" = "und", reemplaza?: string): CostoPreparacion =>
  ({ ref, tipo: reemplaza ? "producto" : "insumo", nombre: ref, categoria: null, unidad, costo, reemplaza: reemplaza ?? null });
const lineas = [{ ref: "AT-1", nombre: "Torta", unidad: "und", cantidad: 1 }, { ref: "AT-9", nombre: "Frosting", unidad: "und", cantidad: 1 }, { ref: "PC", nombre: "Pecana", unidad: "g", cantidad: 100 }];
const recetas: RecetaSistema[] = [
  { id: 1, nombre: "Torta X - Entera", tipo: "producto", categoria: null, reemplaza: "CF-1", detalle: { rendimiento: 1, merma: 0, ingredientes: lineas } },
  { id: 2, nombre: "Torta X - Porción", tipo: "producto", categoria: null, reemplaza: "CF-2", detalle: { rendimiento: 8, merma: 0, ingredientes: lineas } },
  { id: 3, nombre: "Sánguche", tipo: "producto", categoria: null, reemplaza: "CF-3", detalle: { rendimiento: 1, merma: 0, ingredientes: [{ ref: "AT-5", nombre: "Pan", unidad: "und", cantidad: 1 }, { ref: "JM", nombre: "Jamón", unidad: "und", cantidad: 1 }] } },
];
// Torta 40 + frosting 4 + pecana 100 g a 30/kg (3) = 47 la entera; 47/8 la porción.
const cafeteria = [item("AT-1", 40), item("AT-9", 4), item("PC", 30, "kg"), item("AT-5", 1), item("JM", 5), item("REC:1", 47, "und", "CF-1"), item("REC:2", 47 / 8, "und", "CF-2"), item("REC:3", 6, "und", "CF-3")];
const insumos: Record<string, number> = { "AT-1": 14, "AT-9": 1.5, "AT-2": 1, "AT-5": 0.4 };
const datos: DatosViaje = { carta, recetas, cafeteria, insumosAtelier: (r) => insumos[r] ?? null, nombreAtelier: (r) => (r === "AT-1" ? "Torta X" : null) };

describe("armarViajes", () => {
  const viajes = armarViajes(datos);
  const torta = viajes.find((v) => v.atRef === "AT-1")!;

  it("Atelier: sus insumos frente al precio interno", () => {
    expect(torta.nombre).toBe("Torta X");
    expect(torta.atelier).toMatchObject({ costo: 14, precio: 40, gana: 26 });
    expect(torta.atelier!.foodCost).toBeCloseTo(0.35);
    expect(torta.atelier!.margen).toBeCloseTo(0.65);
  });

  it("Cafetería: compra a Atelier + lo que agrega, entera y por porción", () => {
    const [porcion, entera] = [torta.formatos.find((f) => f.ref === "CF-2")!, torta.formatos.find((f) => f.ref === "CF-1")!];
    expect(entera).toMatchObject({ porciones: 1, compra: 44, agrega: 3, porUnidadAtelier: 80 });
    expect(entera.cafeteria).toMatchObject({ costo: 47, precio: 80, gana: 33 });
    expect(porcion.porciones).toBe(8);
    expect(porcion.compra).toBeCloseTo(5.5);
    expect(porcion.cafeteria.costo).toBeCloseTo(5.88);
    expect(porcion.porUnidadAtelier).toBe(96);
    // La entera primero (1 porción), después la porción.
    expect(torta.formatos.map((f) => f.ref)).toEqual(["CF-1", "CF-2"]);
  });

  it("Grupo: insumos de Atelier + lo que agrega la cafetería, frente al precio de carta", () => {
    const entera = torta.formatos.find((f) => f.ref === "CF-1")!;
    expect(entera.grupo.costo).toBeCloseTo(14 + 1.5 + 3);
    expect(entera.grupo.foodCost).toBeCloseTo(18.5 / 80);
  });

  it("lo de Atelier vendido tal cual también viaja; lo de fuera de la carta y el sánguche no", () => {
    const alfajor = viajes.find((v) => v.atRef === "AT-2")!;
    expect(alfajor.formatos).toHaveLength(1);
    expect(alfajor.formatos[0]).toMatchObject({ compra: 3, agrega: 0, porciones: 1 });
    expect(alfajor.formatos[0].grupo.costo).toBe(1);
    expect(viajes.some((v) => v.atRef === "AT-3" || v.atRef === "AT-5")).toBe(false);
  });

  it("sin insumos de Atelier conocidos, su paso queda vacío", () => {
    const v = armarViajes({ ...datos, insumosAtelier: () => null });
    expect(v.find((x) => x.atRef === "AT-1")!.atelier).toBeNull();
  });
});

describe("simularFormato", () => {
  // Torta inventada: la cafetería la paga 40 y le agrega 8 → 48 por torta (6 por porción, 8 porciones).
  const base = { ref: "X", nombre: "X", seccion: null, compra: 5, agrega: 1, porUnidadAtelier: 0, metaCafeteria: 0.55 };
  const porcion = { ...base, porciones: 8, cafeteria: { costo: 6, precio: 12, foodCost: 0.5, margen: 0.5, gana: 6 }, grupo: { costo: 3, precio: 12, foodCost: 0.25, margen: 0.75, gana: 9 } };
  it("multiplica por las porciones de una unidad de Atelier y recalcula con el precio simulado", () => {
    expect(simularFormato(porcion, 12)).toMatchObject({ venta: 96, costo: 48, gana: 48, margen: 0.5, ganaGrupo: 72 });
    const s = simularFormato(porcion, 12.5);
    expect(s.venta).toBe(100);
    expect(s.gana).toBe(52);
    expect(s.foodCost).toBeCloseTo(0.48);
  });
});
