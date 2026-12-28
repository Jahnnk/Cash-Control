import { describe, expect, it } from "vitest";
import { leerCargos, lineasCargo, totalCargos, type Cargo } from "../cargos";
import { documentoB2B, mensajeB2B, vistaB2B, type FilaB2B } from "../b2b";

const CARGOS: Cargo[] = [{ tipo: "packaging", monto: 1.1, porPersona: true }, { tipo: "delivery", monto: 50, porPersona: false }];

describe("packaging, delivery y servicio", () => {
  it("por persona se multiplica; en total, no", () => {
    expect(lineasCargo(CARGOS, 15)).toEqual([{ nombre: "Packaging", cantidad: 15, unitario: 1.1, subtotal: 16.5 }, { nombre: "Delivery", cantidad: null, unitario: 50, subtotal: 50 }]);
    expect(totalCargos(CARGOS, 15)).toBe(66.5);
    expect(totalCargos(null, 15)).toBe(0);
  });
  it("revisa lo que llega: ni negativos, ni repetidos, ni inventados", () => {
    expect(leerCargos(undefined, true)).toEqual({ ok: true, cargos: [] });
    expect(leerCargos([CARGOS[1], CARGOS[0]], true)).toEqual({ ok: true, cargos: CARGOS });
    expect(leerCargos([CARGOS[0]], false)).toMatchObject({ cargos: [{ porPersona: false }] });
    for (const malo of ["x", [null], [{ tipo: "otro", monto: 1 }], [CARGOS[0], CARGOS[0]], [{ tipo: "delivery", monto: -5 }], [{ tipo: "delivery", monto: "5" }], [{ tipo: "delivery", monto: NaN }]]) expect(leerCargos(malo, true).ok).toBe(false);
  });
  it("en un pedido B2B salen en el mensaje y el documento, y no cambian el margen", () => {
    const f: FilaB2B = {
      id: "x", numero: "COT-ATE-2026-001", tipo: "pedido", cliente: "Cliente", ruc: null, contacto: null, entrega: "2027-01-05", lugar: null,
      lineas: [{ ref: "A", nombre: "Pan A", lista: 5, precio: 5, cantidad: 4 }], total: 70, tasa: 0.15, costos: { A: 2 }, cargos: [CARGOS[1]],
      estado: "borrador", aprobacion: null, solicitudNota: null, respuestaNota: null, emitidaEl: "2026-12-28", validaHasta: "2027-01-05", condiciones: [], version: 1, creadoPor: "Luis",
    };
    expect(mensajeB2B(f)).toContain("• Pan A: 4 × S/ 5.00 = S/ 20.00\n• Delivery: S/ 50.00");
    expect(documentoB2B(f).tabla?.filas).toEqual([["Pan A", "4", "S/ 5.00", "S/ 20.00"], ["Delivery", "", "", "S/ 50.00"]]);
    expect(documentoB2B(f).cifras[2]).toEqual(["Total", "S/ 70.00"]);
    expect(vistaB2B(f, "2026-12-28", true).interno?.margenTotal).toBeCloseTo(0.6);
    expect(mensajeB2B({ ...f, cargos: null })).not.toContain("Delivery");
  });
});
