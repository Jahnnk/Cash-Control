import { describe, expect, it } from "vitest";
import { armarSede } from "../presupuesto";
import { bloquesDeGasto, deudasDelMes, pagosSinFicha, totalDe } from "../gastos-del-mes";
import type { EstadoFinanciamiento } from "../financiamientos";

const ctx = { enCurso: false, avanceMes: 100 };
const sede = armarSede({
  businessId: 2, sede: "Sede", ventaEsperada: 10000, ventaReal: 10000,
  lineas: [
    { categoria: "INSUMOS", modo: "pct", valor: 30 },
    { categoria: "PLANILLA", modo: "soles", valor: 4000 },
    { categoria: "ALQUILER", modo: "soles", valor: 1000 },
    { categoria: "PRÉSTAMOS Y TARJETAS", modo: "soles", valor: 500 },
  ],
  real: { INSUMOS: 3500, PLANILLA: 4000, ALQUILER: 1000, "PRÉSTAMOS Y TARJETAS": 500, EQUIPOS: 200, AHORRO: 300 },
}, ctx);

describe("bloquesDeGasto", () => {
  const b = bloquesDeGasto(sede.areas);
  it("separa variables, fijos y préstamos", () => {
    expect(b.variables.map((c) => c.categoria)).toEqual(["INSUMOS"]);
    expect(b.fijos.map((c) => c.categoria)).toEqual(["PLANILLA", "ALQUILER"]);
    expect(b.prestamos.map((c) => c.categoria)).toEqual(["PRÉSTAMOS Y TARJETAS"]);
  });
  it("suma cada bloque y deja inversión y ahorro aparte", () => {
    expect(b.totales.variables).toMatchObject({ presupuestado: 3000, real: 3500, semaforo: "rojo" });
    expect(b.totales.fijos).toMatchObject({ presupuestado: 5000, real: 5000, ejecucion: 100 });
    expect(b.inversion).toBe(200);
    expect(b.ahorro).toBe(300);
  });
  it("un bloque vacío no tiene presupuesto", () => {
    expect(totalDe([])).toEqual({ presupuestado: null, real: 0, ejecucion: null, semaforo: "neutro" });
  });
});

const deuda = (o: Partial<EstadoFinanciamiento>): EstadoFinanciamiento => ({
  id: 1, businessId: 2, sede: "Sede", nombre: "Préstamo", acreedor: null, patron: null, diaPago: 8, cuota: 400, montoOriginal: 4800,
  cuotasTotal: 12, incluyeIntereses: false, desde: "2026-06-01", pagado: 0, cuotasPagadas: 0, ultimoPago: null, saldo: 4800,
  cuotasFaltan: 12, faltaDato: [], saldado: false, cuotasAnteriores: 0, terminaEn: "2027-05", pagadoPorMes: {}, ...o,
});

describe("deudasDelMes", () => {
  it("solo las que tocan ese mes y de esas sedes, con lo pagado del mes", () => {
    const ds = [
      deuda({ id: 1, pagadoPorMes: { "2026-11": 400 } }),
      deuda({ id: 2, desde: "2027-03-01", terminaEn: "2027-08" }),
      deuda({ id: 3, businessId: 1 }),
      deuda({ id: 4, terminaEn: "2026-10" }),
    ];
    expect(deudasDelMes(ds, "2026-11", [2]).map((d) => [d.id, d.pagado])).toEqual([[1, 400]]);
  });
  it("pagos sin ficha del mes", () => {
    const p = [{ fecha: "2026-11-05", monto: 100, concepto: "x", businessId: 2 }, { fecha: "2026-10-05", monto: 50, concepto: "y", businessId: 2 }];
    expect(pagosSinFicha(p, "2026-11", [2])).toBe(100);
  });
});
