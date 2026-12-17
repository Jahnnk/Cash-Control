import { describe, expect, it } from "vitest";
import { alertaPorCosto, primerDomingo, proximaRonda, restarDias, revisarRegla } from "./alerta-costo";
import { filaNuevaCarta, type ProductoNuevaCarta } from "./nueva-carta";
import type { FotoConArchivo } from "./precios-vigentes";

// Datos de ejemplo (no son precios reales).
const foto = (p: Partial<FotoConArchivo>): FotoConArchivo => ({
  fecha: "2026-01-01", origen: "Cafetería", sku: "IN-1", nombre: "Insumo uno", unidad: "kg", precio: 10, archivo: "Sistema", ...p,
});
const prod = (p: Partial<ProductoNuevaCarta> = {}): ProductoNuevaCarta => ({
  ref: "CF-1", nombre: "Producto", seccion: "S", titulo: "SÁNGUCHES", precio: 10, costo: 4, metaPct: 30,
  unidades: { 2: 7, 3: 0 }, sugerido: null, veredicto: "cuidar", ...p,
});

describe("alertaPorCosto", () => {
  const insumos = [{ ref: "CF-1", origen: "Cafetería" as const, aportes: [{ sku: "IN-1", costo: 2 }, { sku: "IN-2", costo: 2 }] }];

  it("avisa el insumo que subió 10% o más y el producto que lo lleva", () => {
    const fotos = [foto({ fecha: "2026-01-01", precio: 10 }), foto({ fecha: "2026-03-01", precio: 12.5 })];
    const a = alertaPorCosto(fotos, "2026-03-10", insumos, [prod()]);
    expect(a.alertas).toHaveLength(1);
    expect(a.alertas[0]).toMatchObject({ sku: "IN-1", antes: 10, ahora: 12.5, alzaPct: 25 });
    // Costo de hoy 4, el insumo pesa la mitad (2); lo que sumó el alza: 2 × 25/125 = 0.40 por unidad.
    expect(a.alertas[0].productos[0]).toMatchObject({ extraUnidad: 0.4, insumosPct: 40, pasaMeta: true });
    // 7 por semana = 30 al mes → S/ 12
    expect(a.extraMes).toBe(12);
    expect(a.pasanMeta).toBe(1);
  });

  it("no lista los productos a los que el alza les sube menos de un céntimo", () => {
    const poco = [{ ref: "CF-1", origen: "Cafetería" as const, aportes: [{ sku: "IN-1", costo: 0.01 }, { sku: "IN-2", costo: 4 }] }];
    const fotos = [foto({ fecha: "2026-01-01", precio: 10 }), foto({ fecha: "2026-03-01", precio: 12.5 })];
    const a = alertaPorCosto(fotos, "2026-03-10", poco, [prod()]);
    expect(a.alertas[0]).toMatchObject({ productos: [], menores: 1 });
    expect(a.productos).toBe(0);
  });

  it("compara contra el precio de hace 90 días, no contra el primero", () => {
    const fotos = [foto({ fecha: "2026-01-01", precio: 8 }), foto({ fecha: "2026-02-01", precio: 12 }), foto({ fecha: "2026-06-01", precio: 12.5 })];
    // Hace 90 días (desde el 10-jun) valía 12: sube 4%, no avisa.
    expect(alertaPorCosto(fotos, "2026-06-10", insumos, [prod()]).alertas).toHaveLength(0);
  });

  it("no avisa alzas chicas, bajas ni cambios de unidad", () => {
    const fotos = [
      foto({ fecha: "2026-01-01", precio: 10 }), foto({ fecha: "2026-03-01", precio: 10.5 }),
      foto({ sku: "IN-2", fecha: "2026-01-01", precio: 10 }), foto({ sku: "IN-2", fecha: "2026-03-01", precio: 20, unidad: "und" }),
    ];
    expect(alertaPorCosto(fotos, "2026-03-10", insumos, [prod()]).alertas).toHaveLength(0);
  });

  it("avisa la compra de Control de Caja que cuesta 10% más que la receta", () => {
    const fotos = [foto({ fecha: "2026-01-01", precio: 10 })];
    const compras = [{ origen: "Cafetería" as const, sku: "IN-1", precio: 12, fecha: "2026-03-05", proveedor: "Proveedor A" }];
    const a = alertaPorCosto(fotos, "2026-03-10", insumos, [prod()], new Map(), compras);
    expect(a.alertas[0]).toMatchObject({ fuente: "compra", proveedor: "Proveedor A", antes: 10, ahora: 12, alzaPct: 20 });
    // La receta todavía no lo sabe: costo 4, el insumo pesa la mitad → 2 × 20% = 0.40 por unidad.
    expect(a.alertas[0].productos[0].extraUnidad).toBe(0.4);
  });

  // El margen y el mínimo en soles los pone «Precios por revisar»; aquí solo se descartan las viejas y las que bajan.
  it("no avisa compras viejas ni las que cuestan menos que la receta", () => {
    const fotos = [foto({ fecha: "2026-01-01", precio: 10 })];
    const vieja = [{ origen: "Cafetería" as const, sku: "IN-1", precio: 15, fecha: "2025-10-01", proveedor: "P" }];
    const baja = [{ origen: "Cafetería" as const, sku: "IN-1", precio: 9, fecha: "2026-03-05", proveedor: "P" }];
    expect(alertaPorCosto(fotos, "2026-03-10", insumos, [prod()], new Map(), vieja).alertas).toHaveLength(0);
    expect(alertaPorCosto(fotos, "2026-03-10", insumos, [prod()], new Map(), baja).alertas).toHaveLength(0);
  });

  it("cuenta aparte lo que subió pero no lleva ningún producto de la carta", () => {
    const fotos = [foto({ sku: "IN-9", fecha: "2026-01-01" }), foto({ sku: "IN-9", fecha: "2026-03-01", precio: 20 })];
    const a = alertaPorCosto(fotos, "2026-03-10", insumos, [prod()]);
    expect(a.alertas).toHaveLength(0);
    expect(a.sinCarta).toBe(1);
  });
});

describe("regla de la casa", () => {
  it("la ronda es el primer domingo de marzo o de agosto", () => {
    expect(primerDomingo(2027, 3)).toBe("2027-03-07");
    expect(proximaRonda("2026-12-17")).toBe("2027-03-07");
    expect(proximaRonda("2027-03-08")).toBe(primerDomingo(2027, 8));
    expect(restarDias("2026-03-01", 1)).toBe("2026-02-28");
  });

  it("marca lo que pasa el tope, lo que se arregla con receta y el ancla que sube antes que el resto", () => {
    const esc = { insumosPct: 0, caidaPct: 0 };
    const filas = [
      filaNuevaCarta(prod({ ref: "A" }), { A: 12 }, esc), // +20%
      filaNuevaCarta(prod({ ref: "B", veredicto: "costo" }), { B: 10.5 }, esc),
      filaNuevaCarta(prod({ ref: "C", nombre: "Americano", titulo: "CAFÉ" }), { C: 10.5 }, esc),
      filaNuevaCarta(prod({ ref: "D", nombre: "Latte", titulo: "CAFÉ" }), {}, esc),
      filaNuevaCarta(prod({ ref: "E" }), { E: 11 }, esc), // +10%: cumple
    ];
    expect(revisarRegla(filas).map((x) => `${x.ref}:${x.motivo}`)).toEqual(["A:tope", "B:receta", "C:ancla"]);
  });

  it("el ancla puede subir si ya sube todo lo demás de su sección", () => {
    const esc = { insumosPct: 0, caidaPct: 0 };
    const filas = [
      filaNuevaCarta(prod({ ref: "C", nombre: "Americano", titulo: "CAFÉ" }), { C: 10.5 }, esc),
      filaNuevaCarta(prod({ ref: "D", nombre: "Latte", titulo: "CAFÉ" }), { D: 10.5 }, esc),
    ];
    expect(revisarRegla(filas)).toEqual([]);
  });
});
