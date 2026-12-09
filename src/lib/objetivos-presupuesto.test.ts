import { describe, expect, it } from "vitest";
import {
  CATEGORIAS_DE_GRUPO, estadoDe, grupoDe, mesConfiable, mezclarLineas, resumenCelda, sugerenciaConfiable, ventaBaseDe, type MesBase,
} from "./objetivos-presupuesto";
import { CATEGORIAS_PRESUPUESTABLES } from "./presupuesto";

describe("grupos", () => {
  it("variables, préstamos y fijos salen de la lista única", () => {
    expect(grupoDe("INSUMOS")).toBe("variables");
    expect(grupoDe("CAJA CHICA")).toBe("variables");
    expect(grupoDe("PRÉSTAMOS Y TARJETAS")).toBe("prestamos");
    expect(grupoDe("PLANILLA")).toBe("fijos");
    expect(grupoDe("IMPUESTOS")).toBe("fijos");
  });
  it("inversión y ahorro no entran en ninguno", () => {
    expect(grupoDe("EQUIPOS")).toBeNull();
    expect(grupoDe("AHORRO")).toBeNull();
    expect(grupoDe("UTILIDADES A SOCIOS")).toBeNull();
  });
  it("ninguna categoría está en dos grupos", () => {
    const todas = [...CATEGORIAS_DE_GRUPO.fijos, ...CATEGORIAS_DE_GRUPO.variables, ...CATEGORIAS_DE_GRUPO.prestamos];
    expect(new Set(todas).size).toBe(todas.length);
    expect(todas.every((c) => CATEGORIAS_PRESUPUESTABLES.includes(c))).toBe(true);
  });
});

describe("estado y saldo", () => {
  it("excedido, cerca, ok, sin plan y pendiente", () => {
    expect(estadoDe(1000, 1000.4)).toBe("cerca");
    expect(estadoDe(1000, 1001)).toBe("excedido");
    expect(estadoDe(1000, 900)).toBe("cerca");
    expect(estadoDe(1000, 500)).toBe("ok");
    expect(estadoDe(null, 300)).toBe("sin-plan");
    expect(estadoDe(null, 0)).toBe("pendiente");
  });

  it("los % se pasan a soles con la venta base y el saldo es presupuesto − gastado", () => {
    const r = resumenCelda(
      [
        { categoria: "PLANILLA", modo: "soles", valor: 10000 },
        { categoria: "INSUMOS", modo: "pct", valor: 20 },
        { categoria: "PRÉSTAMOS Y TARJETAS", modo: "soles", valor: 1500 },
        { categoria: "AHORRO", modo: "soles", valor: 4000 },
      ],
      { PLANILLA: 10200, INSUMOS: 7000, "PRÉSTAMOS Y TARJETAS": 1500, AHORRO: 4000, "PRÉSTAMOS ENTRE SEDES": 900 },
      40000,
    );
    expect(r.fijos).toEqual({ presupuesto: 10000, real: 10200, saldo: -200, estado: "excedido" });
    expect(r.variables).toEqual({ presupuesto: 8000, real: 7000, saldo: 1000, estado: "ok" });
    expect(r.prestamos.estado).toBe("cerca");
    // El ahorro y los préstamos entre sedes no entran en los tres grupos.
    expect(r.total).toEqual({ presupuesto: 19500, real: 18700, saldo: 800, estado: "cerca" });
  });

  it("sin venta base, los % quedan sin presupuesto (no se inventa)", () => {
    const r = resumenCelda([{ categoria: "INSUMOS", modo: "pct", valor: 20 }], {}, null);
    expect(r.variables.presupuesto).toBeNull();
    expect(r.variables.estado).toBe("pendiente");
  });

  it("venta base: la real si el mes cerró; si no, la esperada", () => {
    expect(ventaBaseDe(40000, 38000, true)).toBe(38000);
    expect(ventaBaseDe(40000, 38000, false)).toBe(40000);
    expect(ventaBaseDe(40000, null, true)).toBe(40000);
    expect(ventaBaseDe(null, null, false)).toBeNull();
  });
});

const mes = (o: Partial<MesBase>): MesBase => ({
  businessId: 3, mes: "2026-09", ventas: 40000, real: { PLANILLA: 11000, INSUMOS: 8000 }, mesCompleto: true, conResultado: true, ...o,
});

describe("sugerencia", () => {
  it("un mes de Atelier o Fonavi antes de abril de 2026 no es confiable", () => {
    expect(mesConfiable(mes({ businessId: 1, mes: "2026-03" }))).toBe(false);
    expect(mesConfiable(mes({ businessId: 2, mes: "2026-03" }))).toBe(false);
    expect(mesConfiable(mes({ businessId: 3, mes: "2026-03" }))).toBe(true);
  });
  it("sin Excel completo, sin venta o sin gastos no es confiable", () => {
    expect(mesConfiable(mes({ mesCompleto: false }))).toBe(false);
    expect(mesConfiable(mes({ conResultado: false }))).toBe(false);
    expect(mesConfiable(mes({ ventas: 0 }))).toBe(false);
    expect(mesConfiable(mes({ real: {} }))).toBe(false);
  });
  it("con 3 meses confiables sugiere fijos en S/ y variables en %", () => {
    const s = sugerenciaConfiable([mes({ mes: "2026-09" }), mes({ mes: "2026-10" }), mes({ mes: "2026-11" })]);
    expect(s.confiable).toBe(true);
    if (!s.confiable) return;
    expect(s.lineas).toEqual(expect.arrayContaining([
      { categoria: "PLANILLA", modo: "soles", valor: 11000 },
      { categoria: "INSUMOS", modo: "pct", valor: 20 },
    ]));
  });
  it("con menos de 3 meses confiables queda pendiente y dice por qué", () => {
    const s = sugerenciaConfiable([mes({ mes: "2026-09" }), mes({ mes: "2026-10", mesCompleto: false }), mes({ mes: "2026-11" })]);
    expect(s.confiable).toBe(false);
    if (s.confiable) return;
    expect(s.porque).toContain("2026-10");
  });
});

describe("mezclar lo editado con el presupuesto", () => {
  it("cambia solo lo editado, quita con 0 y conserva el resto y la parte del administrador", () => {
    const r = mezclarLineas(
      [
        { categoria: "PLANILLA", modo: "soles", valor: 10000, topeCaja: null },
        { categoria: "LIMPIEZA", modo: "soles", valor: 250, topeCaja: 200 },
        { categoria: "AHORRO", modo: "soles", valor: 4000 },
      ],
      [
        { categoria: "LIMPIEZA", valor: 300, modo: "soles" },
        { categoria: "PLANILLA", valor: 0, modo: "soles" },
        { categoria: "INSUMOS", valor: 18.5, modo: "pct" },
      ],
    );
    expect(r).toEqual([
      { categoria: "LIMPIEZA", modo: "soles", valor: 300, topeCaja: 200 },
      { categoria: "AHORRO", modo: "soles", valor: 4000 },
      { categoria: "INSUMOS", modo: "pct", valor: 18.5 },
    ]);
  });
});
