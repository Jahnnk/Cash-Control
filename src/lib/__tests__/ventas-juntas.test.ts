import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/metas-ventas-plan", () => ({}));
vi.mock("@/app/actions/objetivos", () => ({}));
vi.mock("@/app/actions/objetivos-presupuesto", () => ({}));
vi.mock("@/components/toast-provider", () => ({ useToast: () => ({ showToast: () => {} }) }));

import { ContraRitmo, DetalleComparacion, ERAN_UNA_EMPRESA } from "@/app/grupo/direccion/comparacion-ventas";
import { EditarMes } from "@/app/grupo/direccion/objetivos-editar";
import { TarjetaMes, VentasDeLasDosJuntas } from "@/app/grupo/direccion/objetivos-mes";
import { compararVentas, contraRitmo, type ComparacionVentas } from "@/lib/comparacion-ventas";
import { avanceTarjeta, ebitdaEsperado, fechasEntre, ventaAlRitmo } from "@/lib/objetivos-tarjeta";
import { leerVentasInternas, partesDeAtelier, ventasJuntas, type VentasInternas } from "@/lib/ventas-juntas";

// Cifras inventadas (el repo es público). Las reales se comprueban en scripts/regresion/ritmo-atelier-fonavi.test.ts.
const texto = (html: string) => html.replace(/<[^>]+>/g, "");
const pintar = (el: Parameters<typeof renderToStaticMarkup>[0]) => texto(renderToStaticMarkup(el));
const ritmo = (base: number, diasAtencion = 28) => ({ tipo: "ritmo" as const, base, pct: null, anio: "2026", diasAtencion });

describe("el ritmo de la sede", () => {
  it("suma el promedio de cada día de atención; el total, al céntimo", () => {
    // Febrero de 2027: cuatro de cada día.
    expect(ventaAlRitmo(fechasEntre("2027-02-01", "2027-02-28"), [0, 100.004, 100, 100, 100, 100, 50])).toBe(2_200.02);
    expect(ventaAlRitmo(["2027-02-01"], Array(7).fill(0))).toBeNull();
  });
  const comparar = (mesPasado: string, r: { monto: number; anio: string; diasAtencion: number } | null) => compararVentas({
    businessId: 1, mes: mesPasado.replace("2026", "2027"), mesPasado, meta: 10_500, ventaMesCompleto: 8_000, ventasDiarias: new Map(), cierres: [],
    sinComparacion: [{ businessId: 1, mesDesde: "2026-01", mesHasta: "2026-03", motivo: "Eran una." }], ritmo: r,
  });
  it("solo reemplaza al año pasado cuando ese mes es un reparto", () => {
    const r = { monto: 10_000, anio: "2026", diasAtencion: 28 };
    expect(comparar("2026-02", r)).toEqual({ tipo: "ritmo", base: 10_000, pct: 5, anio: "2026", diasAtencion: 28 });
    expect(comparar("2026-02", null)).toEqual({ tipo: "sin_comparacion", motivo: "Eran una." });
    expect(comparar("2026-04", r)).toMatchObject({ tipo: "mes", base: 8_000 });
  });
  it("menos de 0.5% es igual; desde 0.5% ya es un cambio", () => {
    const igual = (meta: number) => contraRitmo(meta, { base: 10_000, diasAtencion: 28 })!.igual;
    expect([10_049, 9_951, 10_050, 9_950].map(igual)).toEqual([true, true, false, false]);
  });
  it("lo dice en palabras: sube, baja o igual", () => {
    const t = (meta: number) => pintar(createElement(ContraRitmo, { ritmo: ritmo(10_000), meta }));
    expect(t(10_510)).toBe("+5.1% sobre su ritmo de 2026 (S/ 10,000)Son S/ 18 más por día");
    expect(t(9_000)).toBe("−10.0% bajo su ritmo de 2026 (S/ 10,000)Son S/ 36 menos por día");
    expect(t(10_010)).toBe("Igual a su ritmo de 2026 (S/ 10,000)");
  });
});

describe("la tarjeta y el formulario de Atelier y Fonavi", () => {
  const avance = avanceTarjeta({ mes: "2027-02", hoy: "2026-12-27", meta: 10_510, pesos: Array(7).fill(1), cerrados: new Set(), ventas: [] });
  const c = { mes: "2027-02", meta: 10_510, avance, comparacion: ritmo(10_000), anioPasado: { mes: "2026-02", vendido: 8_000, byte: null, aMano: true, estimado: true } };
  const comunes = { c, sede: "Atelier", businessId: 1, k: ritmo(10_000), e: { meta: 5, margenMeta: null, impuestosPct: null }, mesActual: "2026-12", onGuardado: () => {} };
  it("la tarjeta muestra el cambio contra su ritmo", () => {
    const t = pintar(createElement(TarjetaMes, { ...comunes, r: { etiqueta: "Ventas 2026", contra: "", monto: 8_000, esMeta: false, estimado: true }, soloMirar: true } as unknown as Parameters<typeof TarjetaMes>[0]));
    expect(t).toContain("+5.1% sobre su ritmo de 2026 (S/ 10,000)");
    expect(t).not.toContain("Sin comparación directa");
  });
  it("«Ver detalle» explica una sola vez por qué", () => {
    const t = pintar(createElement(DetalleComparacion, { comparacion: ritmo(10_000), atencion: null, mes: "2027-02" }));
    expect(t).toBe(ERAN_UNA_EMPRESA);
  });
  it("«Editar» avisa que el reparto no mide el crecimiento y muestra el ritmo", () => {
    const t = pintar(createElement(EditarMes, { ...comunes, contra: "", onCerrar: () => {} } as unknown as Parameters<typeof EditarMes>[0]));
    for (const x of ["Reparto estimado. No sirve para medir el crecimiento.", "Ritmo real de 2026: S/ 10,000.00", "+5.1% sobre su ritmo"]) expect(t).toContain(x);
  });
});

describe("Fonavi + Atelier juntas", () => {
  const internas: VentasInternas = { fraccion: 0.4, mismosDias: { "2026-01": { desde: "2026-01-08", hasta: "2026-01-31", monto: 1_500 } }, atelierSeparado: { "2026-03": 500 } };
  const celda = (m: string, meta: number | null, vendido: number | null, tipo = "ritmo") => ({
    mes: `2027-${m}`, meta, comparacion: { tipo } as ComparacionVentas, anioPasado: { mes: `2026-${m}`, vendido }, atencion: m === "01" ? { dias: 24 } : null,
  });
  const meses = ["2027-01", "2027-02", "2027-03"];
  const calcular = (i: VentasInternas | null = internas, atelier = [celda("01", 1_000, 900), celda("02", 1_000, 1_000), celda("03", 1_000, 1_000)]) =>
    ventasJuntas({ meses, internas: i, atelier, fonavi: [celda("01", 1_000, 900), celda("02", 1_000, 1_000), celda("03", 1_000, 1_000)] });
  it("descuenta la venta interna en la meta y, en marzo, solo de los días ya separados", () => {
    expect(calcular()!.filas).toMatchObject([
      { dias: { desde: 8, hasta: 31 }, antes: 1_500, meta: 1_600 }, { dias: null, antes: 2_000, meta: 1_600 }, { dias: null, antes: 1_800, meta: 1_600 },
    ]);
    expect(calcular()!.filas[1].pct).toBeCloseTo(-20, 6);
  });
  it("si los días cerrados no coinciden con los guardados, no inventa la venta", () => {
    const otros = { ...celda("01", 1_000, 900), atencion: { dias: 21 } };
    expect(calcular(internas, [otros])!.filas).toMatchObject([{ antes: null, pct: null }]);
    expect(calcular({ ...internas, mismosDias: {} })!.filas[0]).toMatchObject({ antes: null, pct: null });
  });
  it("falta una meta: sin cambio; desde abril no aparece", () => {
    expect(calcular(internas, [celda("02", null, 1_000)])!.filas).toMatchObject([{ meta: null, pct: null }]);
    expect(ventasJuntas({ meses: ["2027-04"], internas, atelier: [celda("04", 1, 1, "mes")], fonavi: [celda("04", 1, 1, "mes")] })).toBeNull();
  });
  it("la tabla se pinta; sin el dato, lo dice y no muestra cifras", () => {
    const t = pintar(createElement(VentasDeLasDosJuntas, { juntas: calcular()! }));
    for (const x of ["Fonavi + Atelier juntas, con los mismos días de 2026", "Enero (8 al 31)S/ 1,500S/ 1,600+6.7%", "Descuenta lo que Atelier vende a Fonavi (aproximado)"]) expect(t).toContain(x);
    const sin = pintar(createElement(VentasDeLasDosJuntas, { juntas: calcular(null)! }));
    expect(sin).toContain("Falta cargar cuánto vende Atelier a Fonavi");
    expect(sin).not.toContain("S/");
  });
  it("de qué se compone la meta de Atelier: las dos partes suman la meta", () => {
    const x = partesDeAtelier(1_000.01, 0.4)!;
    expect(x.fonavi.monto + x.resto.monto).toBeCloseTo(1_000.01, 6);
    expect(partesDeAtelier(1_000, null)).toBeNull();
  });
  it("un ajuste mal escrito no se usa", () => {
    expect(leerVentasInternas(internas)).toEqual(internas);
    for (const malo of [null, "0.4", { fraccion: 40 }, { fraccion: "0.4" }, { fraccion: 0.4, atelierSeparado: { "2026-03": "x" } }, { fraccion: 0.4, mismosDias: { "2026-01": { monto: 1 } } }]) expect(leerVentasInternas(malo)).toBeNull();
  });
});

describe("EBITDA objetivo negativo", () => {
  const con = (objetivo: number, gasto: number) => ebitdaEsperado(1_000, [{ categoria: "PLANILLA", modo: "soles", valor: gasto }], objetivo)!;
  it("en ganancia dice «Objetivo por revisar» en ámbar; en pérdida sigue en rojo", () => {
    expect(con(-10, 990)).toMatchObject({ tono: "ojo", texto: "Objetivo por revisar" });
    expect(con(-10, 1_050)).toMatchObject({ tono: "mal", texto: "Pérdida" });
    expect(con(0, 990)).toMatchObject({ tono: "bien", texto: "Llega al objetivo" });
  });
});
