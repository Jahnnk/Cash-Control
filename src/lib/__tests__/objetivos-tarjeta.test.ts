import { describe, expect, it } from "vitest";
import { avanceTarjeta, diasDeAtencion, ebitdaEsperado, fechasEntre, pesosPorDiaSemana, repartirMeta, sumaDeSedes, TEXTO_ESTADO, type DiaVenta } from "@/lib/objetivos-tarjeta";
import type { Linea } from "@/lib/presupuesto";

// Cifras inventadas (el repo es público). El caso real se comprobó aparte, en una copia local.
const VACACIONES = new Set(fechasEntre("2027-01-01", "2027-01-07"));
/** Domingo vende el doble que los demás días. */
const PESOS = [200, 100, 100, 100, 100, 100, 100];
const dias = (desde: string, hasta: string, venta: number): DiaVenta[] => fechasEntre(desde, hasta).map((fecha) => ({ fecha, venta }));
const avance = (p: Partial<Parameters<typeof avanceTarjeta>[0]> = {}) => avanceTarjeta({
  mes: "2027-01", hoy: "2027-01-18", meta: 28_000, ventas: dias("2027-01-08", "2027-01-17", 1_300), cerrados: VACACIONES, pesos: PESOS, ...p,
});

describe("reparto de la meta por día", () => {
  it("suma exactamente la meta, con céntimos y pesos desiguales", () => {
    for (const [mes, meta] of [["2027-01", 31_234.57], ["2027-02", 9_999.99], ["2027-03", 0.05]] as const) {
      const r = repartirMeta(meta, diasDeAtencion(mes, VACACIONES), [333.33, 0, 71.7, 128.9, 99.1, 10, 55.5]);
      expect([...r.values()].reduce((t, x) => t + Math.round(x * 100), 0)).toBe(Math.round(meta * 100));
      expect([...r.values()].every((x) => x >= 0)).toBe(true);
    }
  });
  it("enero de 2027: solo del 8 al 31; sin historia, en partes iguales", () => {
    const d = diasDeAtencion("2027-01", VACACIONES);
    expect([d[0], d.at(-1), d.length]).toEqual(["2027-01-08", "2027-01-31", 24]);
    expect([...new Set(repartirMeta(2_400, d, Array(7).fill(0)).values())]).toEqual([100]);
  });
  it("el peso cuenta como cero los días sin venta", () => {
    // Dos lunes: uno vendió 100 y el otro nada.
    const p = pesosPorDiaSemana(new Map([["2026-11-02", 100]]), { desde: "2026-11-02", hasta: "2026-11-15" });
    expect(p).toEqual([0, 50, 0, 0, 0, 0, 0]);
  });
});

describe("avance de la tarjeta", () => {
  // 24 días de atención con 4 domingos (10, 17, 24, 31) = 28 partes de 1,000. Al 17: 8 días + 2 domingos = 12,000.
  it("mes en curso: vendido, debería ir, falta por día y días que quedan", () => {
    expect(avance()).toMatchObject({ estado: "en-meta", vendido: 13_000, deberia: 12_000, corte: "2027-01-17", diasAtencion: 24, diasQuedan: 14, falta: 15_000, faltan: [] });
    expect(avance().faltaPorDia).toBeCloseTo(15_000 / 14, 6);
    expect(Math.round(avance().pct!)).toBe(46);
  });
  it("estados: 100% en meta, 95% cerca, menos por debajo", () => {
    const con = (total: number) => avance({ ventas: [...dias("2027-01-08", "2027-01-16", 1), { fecha: "2027-01-17", venta: total - 9 }] }).estado;
    expect([con(12_000), con(11_999.99), con(11_400), con(11_399.99)].map((e) => TEXTO_ESTADO[e])).toEqual(["En meta", "Cerca", "Cerca", "Por debajo"]);
  });
  it("no cuenta el día en curso ni las ventas de antes de abrir", () => {
    const ventas = [...dias("2027-01-08", "2027-01-17", 1_300), { fecha: "2027-01-18", venta: 999 }, { fecha: "2027-01-03", venta: 500 }];
    expect(avance({ ventas })).toMatchObject({ vendido: 13_000, corte: "2027-01-17" });
  });
  it("un reporte subido antes del cierre no es el corte; en medio, se avisa", () => {
    const v = dias("2027-01-08", "2027-01-17", 1_000);
    expect(avance({ ventas: v.map((x) => (x.fecha === "2027-01-17" ? { ...x, parcial: true } : x)) })).toMatchObject({ corte: "2027-01-16", vendido: 9_000, diasQuedan: 15 });
    expect(avance({ ventas: v.map((x) => (x.fecha === "2027-01-12" ? { ...x, parcial: true } : x)) }).faltan).toEqual(["2027-01-12"]);
  });
  it("días sin datos: se avisan si la sede atendía; los cerrados y los que no reporta, no", () => {
    const ventas = dias("2027-01-08", "2027-01-17", 1_300).filter((v) => !["2027-01-10", "2027-01-12"].includes(v.fecha));
    expect(avance({ ventas }).faltan).toEqual(["2027-01-10", "2027-01-12"]);
    expect(avance({ ventas, diasQueReporta: [1, 2, 3, 4, 5, 6] }).faltan).toEqual(["2027-01-12"]);
    expect(avance({ ventas, cerrados: new Set([...VACACIONES, "2027-01-10", "2027-01-12"]) })).toMatchObject({ faltan: [], diasAtencion: 22 });
  });
  it("ventas en cero: el día se avisa como falta por cargar; todo en cero = sin ventas cargadas", () => {
    const ventas = dias("2027-01-08", "2027-01-17", 1_300).map((v) => (["2027-01-12", "2027-01-17"].includes(v.fecha) ? { ...v, venta: 0 } : v));
    expect(avance({ ventas })).toMatchObject({ corte: "2027-01-16", faltan: ["2027-01-12"], vendido: 10_400 });
    expect(avance({ ventas: dias("2027-01-08", "2027-01-17", 0) })).toMatchObject({ estado: "sin-datos", vendido: 0, faltaPorDia: null, diasQuedan: 14 });
  });
  it("mes sin empezar: gris, sin avance; también durante las vacaciones del inicio", () => {
    for (const hoy of ["2026-12-27", "2027-01-05", "2027-01-08"]) expect(avance({ hoy, ventas: [] })).toMatchObject({ estado: "por-empezar", deberia: null, corte: null, diasQuedan: 24 });
    expect(avance({ hoy: "2027-01-10", ventas: [] })).toMatchObject({ estado: "sin-datos", faltan: ["2027-01-08", "2027-01-09"] });
  });
  it("meta cumplida antes de fin de mes: no pide más por día", () => {
    expect(avance({ ventas: dias("2027-01-08", "2027-01-17", 2_800) })).toMatchObject({ cumplida: true, falta: 0, faltaPorDia: null, diasQuedan: 14 });
  });
  it("último día del mes y mes terminado", () => {
    const hasta30 = dias("2027-01-08", "2027-01-30", 1_000);
    expect(avance({ hoy: "2027-01-31", ventas: hasta30 })).toMatchObject({ diasQuedan: 1, falta: 5_000, faltaPorDia: 5_000 });
    // Terminado: ya no quedan días; se dice cuánto faltó y qué día no se cargó.
    expect(avance({ hoy: "2027-02-01", ventas: hasta30 })).toMatchObject({ diasQuedan: 0, faltaPorDia: null, falta: 5_000, deberia: 28_000, faltan: ["2027-01-31"] });
  });
  it("sin meta: muestra lo vendido y no juzga", () => {
    expect(avance({ meta: null })).toMatchObject({ estado: "sin-meta", vendido: 13_000, deberia: null, pct: null, faltaPorDia: null });
  });
});

describe("EBITDA si se cumple la meta", () => {
  const lineas: Linea[] = [
    { categoria: "INSUMOS", modo: "pct", valor: 40 }, { categoria: "PLANILLA", modo: "soles", valor: 5_000 },
    // Nada de esto entra en el EBITDA.
    { categoria: "IMPUESTOS", modo: "pct", valor: 1 }, { categoria: "AHORRO", modo: "soles", valor: 900 }, { categoria: "UTILIDADES A SOCIOS", modo: "soles", valor: 800 },
    { categoria: "PRÉSTAMOS Y TARJETAS", modo: "soles", valor: 700 }, { categoria: "EQUIPOS", modo: "soles", valor: 600 },
  ];
  it("resta solo costos y gastos, y se mueve con la meta", () => {
    expect(ebitdaEsperado(10_000, lineas, 10)).toMatchObject({ presupuesto: 9_000, ebitda: 1_000, pct: 10, gastoPermitido: 9_000, pasado: 0, tono: "bien" });
    expect(ebitdaEsperado(20_000, lineas, 10)).toMatchObject({ presupuesto: 13_000, ebitda: 7_000 });
  });
  it("entre cero y el objetivo: ámbar, y dice por cuánto se pasó el presupuesto", () => {
    expect(ebitdaEsperado(10_000, lineas, 15)).toMatchObject({ tono: "ojo", pasado: 500, gastoPermitido: 8_500 });
  });
  it("negativo: siempre rojo, incluso si el objetivo es más negativo todavía", () => {
    for (const objetivo of [10, 0, -5, -50, null]) expect(ebitdaEsperado(8_000, lineas, objetivo)).toMatchObject({ ebitda: -200, tono: "mal", texto: "Pérdida" });
  });
  it("cero con objetivo negativo no es pérdida: es un objetivo por revisar; sin objetivo no juzga", () => {
    const justo: Linea[] = [{ categoria: "PLANILLA", modo: "soles", valor: 1_000 }];
    expect(ebitdaEsperado(1_000, justo, -5)).toMatchObject({ ebitda: 0, tono: "ojo" });
    expect(ebitdaEsperado(1_100, justo, null)).toMatchObject({ tono: "neutro", gastoPermitido: null });
  });
  it("sin meta o sin presupuesto no inventa", () => {
    expect(ebitdaEsperado(null, lineas, 10)).toBeNull();
    expect(ebitdaEsperado(1_000, [], 10)).toBeNull();
    expect(ebitdaEsperado(1_000, lineas.slice(2), 10)).toBeNull();
  });
});

describe("suma de sedes", () => {
  const meses = ["2027-01", "2027-02", "2027-03"];
  const sede = (nombre: string, metas: (number | null)[]) => ({ sede: nombre, celdas: meses.map((mes, i) => ({ mes, meta: metas[i] })) });
  const [a, b, c] = [sede("Atelier", [100.1, 200.2, 300.3]), sede("Fonavi", [10, 20, 30]), sede("Centro", [1, null, 3])];
  it("suma por mes y trimestre", () => {
    const r = sumaDeSedes(meses, [a, b]);
    expect(r.porMes.map((m) => m.meta)).toEqual([110.1, 220.2, 330.3]);
    expect(r.trimestre).toEqual({ meta: 660.6, sinMeta: [] });
  });
  it("una sede que el usuario no puede ver no llega y no suma", () => {
    expect(sumaDeSedes(meses, [b]).trimestre).toEqual({ meta: 60, sinMeta: [] });
    expect(sumaDeSedes(meses, []).trimestre.meta).toBe(0);
  });
  it("si falta la meta de una sede, lo dice", () => {
    expect(sumaDeSedes(meses, [b, c]).porMes[1]).toEqual({ mes: "2027-02", meta: 20, sinMeta: ["Centro"] });
  });
});
