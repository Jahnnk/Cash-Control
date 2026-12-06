import { describe, expect, it } from "vitest";
import { cajaDe, liquidezDe, mesesCerradosAntes, promedioPagos, resultadoDe } from "@/lib/tablero";
import { parteDeEntrada, parteDeSalida, partesDeCaja, type GastoMes, type IngresoMes } from "@/lib/seis-cifras-mes";
import { cifrasDelGrupo, type CifrasSede } from "@/lib/seis-cifras";
import type { Cada100 } from "@/lib/cada-100";

// Números inventados: el repo es público.
const cada = (modo: Cada100["modo"], ventas: number | null, variables: number, ebitda: number): Cada100 => ({
  businessId: 2, sede: "Fonavi", modo, porque: modo === "sin-datos" ? "Sin Excel de este mes" : null, provisional: false, ventas, corte: null,
  termometro: null, caja: null, fuenteFijos: null, fijosEsperados: null,
  lineas: modo === "sin-datos" ? [] : [
    { clave: "variables", etiqueta: "", ayuda: "", cien: 0, meta: 33.3, sentido: "tope", tono: "bien", monto: variables, nota: null },
    { clave: "ebitda", etiqueta: "", ayuda: "", cien: 20, meta: 33.3, sentido: "piso", tono: "ojo", monto: ebitda, nota: null },
  ],
});

const gasto = (categoria: string, monto: number, extra: Partial<GastoMes> = {}): GastoMes => ({
  id: categoria + monto, fecha: "2030-05-10", categoria, concepto: null, monto, propio: monto, metodo: "transferencia",
  prestamoSocio: false, viaBanco: true, transferenciaInterna: false, importado: true, ...extra,
});
const ingreso = (monto: number, extra: Partial<IngresoMes> = {}): IngresoMes => ({
  id: String(monto), fecha: "2030-05-10", monto, nota: null, metodo: "transferencia", venta: false, reembolso: false,
  noOperativo: null, prestamoSocio: false, viaBanco: true, transferenciaInterna: false, importado: true, ...extra,
});

describe("resultadoDe", () => {
  it("margen bruto = venta − costos variables; el EBITDA es el de cada 100", () => {
    const r = resultadoDe(cada("real", 1000, 400, 200));
    expect(r.margenBruto).toBe(600);
    expect(r.margenPct).toBe(60);
    expect(r.ebitda).toBe(200);
    expect(r.ebitdaPct).toBe(20);
    expect(r.estimado).toBe(false);
  });
  it("sin datos: dice por qué, sin cifras", () => {
    const r = resultadoDe(cada("sin-datos", null, 0, 0));
    expect(r.margenBruto).toBeNull();
    expect(r.porque).toBe("Sin Excel de este mes");
  });
  it("estimado: lo marca", () => {
    expect(resultadoDe(cada("estimado", 1000, 450, 100)).estimado).toBe(true);
  });
});

describe("caja en tres partes", () => {
  const datos = {
    gastos: [
      gasto("INSUMOS", 300), gasto("PLANILLA", 500), gasto("PRÉSTAMOS Y TARJETAS", 200), gasto("PRÉSTAMOS ENTRE SEDES", 100),
      gasto("AHORRO", 150), gasto("EQUIPOS", 80), gasto("UTILIDADES A SOCIOS", 70),
      gasto("INSUMOS", 999, { transferenciaInterna: true }), // no salió de la cuenta
    ],
    ingresos: [
      ingreso(1200, { venta: true }), ingreso(40, { reembolso: true, nota: "Reembolso gasto compartido" }),
      ingreso(500, { noOperativo: "Préstamo", nota: "préstamo familiar" }), ingreso(60, { noOperativo: "Otros", nota: "Cuota préstamo Atelier" }),
      ingreso(90, { noOperativo: "Otros", nota: "Rescate fondos mutuos" }),
    ],
  };
  it("cada fila cae en una sola parte y suman lo que entró y salió", () => {
    const p = partesDeCaja(datos);
    expect(p.operacion).toEqual({ entro: 1240, salio: 800 });
    expect(p.financiamiento).toEqual({ entro: 560, salio: 300 });
    expect(p.ahorroInversion).toEqual({ entro: 90, salio: 300 });
    const c = cajaDe(p)!;
    expect(c.operacion).toBe(440);
    expect(c.cambio).toBe(1890 - 1400);
  });
  it("una venta nunca es préstamo aunque la nota lo diga", () => {
    expect(parteDeEntrada(ingreso(10, { venta: true, nota: "venta préstamo de vitrina" }))).toBe("operacion");
    expect(parteDeSalida("POR ACLARAR")).toBe("operacion");
  });
  it("en el grupo, el préstamo entre sedes se cancela", () => {
    const base = cifrasDelGrupo([]);
    expect(base.caja.partes).toBeUndefined();
    const sede = (id: number, partes: CifrasSede["caja"]["partes"]) => ({
      businessId: id, sede: "", ventas: null, conResultado: false, sinResultadoPorque: "", costos: 0, gastos: 0, planilla: 0, sueldoSocios: 0, impuestos: 0,
      compraAtelier: 0, mesCompleto: true, caja: { entro: 0, salio: 0, flujo: 0, partes },
      fuera: { deudas: 0, inversion: 0, noEsGasto: 0, otrasSedes: 0, ahorro: 0, reparto: 0, rescate: 0, pagadoPorSocio: 0 },
    }) as unknown as CifrasSede;
    const cero = { entro: 0, salio: 0 };
    const g = cifrasDelGrupo([
      sede(2, { operacion: cero, financiamiento: { entro: 0, salio: 500 }, ahorroInversion: cero }),
      sede(1, { operacion: cero, financiamiento: { entro: 500, salio: 0 }, ahorroInversion: cero }),
    ]);
    expect(cajaDe(g.caja.partes)!.financiamiento).toBe(0);
  });
});

describe("liquidez", () => {
  it("semanas que cubre el saldo y tono", () => {
    const pagos = promedioPagos([{ mes: "2030-03", partes: { operacion: { entro: 0, salio: 2800 }, financiamiento: { entro: 0, salio: 0 }, ahorroInversion: { entro: 0, salio: 0 } } },
      { mes: "2030-04", partes: { operacion: { entro: 0, salio: 3200 }, financiamiento: { entro: 0, salio: 0 }, ahorroInversion: { entro: 0, salio: 0 } } },
      { mes: "2030-05", partes: undefined }], 0)!;
    expect(pagos.operacion).toBe(3000);
    expect(pagos.meses).toEqual(["2030-03", "2030-04"]);
    const l = liquidezDe(3000, pagos, 500);
    expect(l.semanas).toBe(4.3);
    expect(l.tono).toBe("bien");
    expect(l.sobra).toBe(0);
    expect(liquidezDe(1000, pagos).tono).toBe("mal");
    expect(liquidezDe(null, pagos).semanas).toBeNull();
  });
  it("suma las cuotas de deuda", () => {
    const l = liquidezDe(1000, { operacion: 900, cuotas: 100, meses: ["2030-04"] });
    expect(l.pagos).toBe(1000);
  });
  it("meses cerrados antes del actual", () => {
    expect(mesesCerradosAntes("2030-02")).toEqual(["2029-11", "2029-12", "2030-01"]);
  });
});

describe("serie mes a mes", () => {
  it("un punto lleva las cinco cifras", async () => {
    const { puntoDeSerie } = await import("@/lib/tablero");
    const p = puntoDeSerie("2030-05", cada("real", 1000, 400, 200), 150, 15, { operacion: { entro: 900, salio: 700 }, financiamiento: { entro: 0, salio: 0 }, ahorroInversion: { entro: 0, salio: 0 } });
    expect(p).toMatchObject({ ventas: 1000, margenBruto: 600, margenPct: 60, ebitda: 200, utilidad: 150, utilidadPct: 15, flujo: 200 });
  });
  it("sin resultado no inventa la utilidad", async () => {
    const { puntoDeSerie } = await import("@/lib/tablero");
    expect(puntoDeSerie("2030-05", cada("sin-datos", null, 0, 0), 150, 15, null)).toMatchObject({ utilidad: null, flujo: null });
  });
  it("meses entre dos fechas, cruzando el año", async () => {
    const { mesesEntre } = await import("@/lib/tablero");
    expect(mesesEntre("2029-11", "2030-02")).toEqual(["2029-11", "2029-12", "2030-01", "2030-02"]);
    expect(mesesEntre("2030-03", "2030-02")).toEqual([]);
  });
});
