import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { atencionDelMes, compararVentas, type CierreSede, type ComparacionVentas, type SinComparacion } from "@/lib/comparacion-ventas";
import { metaDesdeAumento } from "@/lib/metas-avance";
import { aumento, DetalleComparacion, PorcentajeMeta } from "@/app/grupo/direccion/comparacion-ventas";

// Cifras inventadas (el repo es público) con los mismos porcentajes que el caso real.
const [ATELIER, FONAVI, CENTRO] = [1, 2, 3];
const cierres: CierreSede[] = [ATELIER, FONAVI, CENTRO].map((businessId) => ({ businessId, desde: "2027-01-01", hasta: "2027-01-07", motivo: "vacaciones" }));
const MOTIVO = "Hasta el 15 de marzo de 2026, Atelier y Fonavi facturaban juntas.";
const sinComparacion: SinComparacion[] = [ATELIER, FONAVI].map((businessId) => ({ businessId, mesDesde: "2026-01", mesHasta: "2026-03", motivo: MOTIVO }));

/** Enero 2026: cerrado el 1; 340 por día del 2 al 7 y 400 por día del 8 al 31 (9,600; mes completo 11,640). */
const enero = () => new Map(Array.from({ length: 30 }, (_, i) => [`2026-01-${String(i + 2).padStart(2, "0")}`, i + 2 <= 7 ? 340 : 400]));
const comparar = (p: Partial<Parameters<typeof compararVentas>[0]> = {}) => compararVentas({
  businessId: CENTRO, mes: "2027-01", mesPasado: "2026-01", meta: 10_090, ventaMesCompleto: 12_110,
  ventasDiarias: enero(), cierres, sinComparacion, ...p,
});
const pantalla = (k: ComparacionVentas, businessId = CENTRO, mes = "2027-01") =>
  renderToStaticMarkup(createElement("div", null,
    createElement(PorcentajeMeta, { comparacion: k, contra: "en febrero de 2026", anioPasado: "2026" }),
    createElement(DetalleComparacion, { comparacion: k, atencion: atencionDelMes(businessId, mes, cierres), mes })));

describe("meta contra los mismos días del año pasado", () => {
  it("mes con cierres: +5.1% contra los mismos días y −16.7% contra el mes completo", () => {
    const k = comparar();
    expect(k).toMatchObject({ tipo: "mismos_dias", base: 9600 });
    if (k.tipo !== "mismos_dias") throw new Error();
    expect(aumento(k.pct!)).toBe("+5.1%");
    expect(aumento(k.pctMesCompleto!)).toBe("−16.7%");
    const html = pantalla(k);
    expect(html).toContain("mismos días");
    expect(html).toContain("text-emerald-700");
    expect(html).not.toContain("text-red-700");
    expect(html).toContain("−16.7% vs mes completo");
    expect(html).toContain("Enero 2027: 24 días por vacaciones");
  });

  it("una corrección a mano del mes no altera los mismos días; el mes completo sí usa la cifra de la tarjeta", () => {
    // El caso real (27-dic-2026): alguien escribió como «mes completo» solo la venta del 8 al 31.
    const conCorreccion = comparar({ ventaMesCompleto: 9_600 });
    const sinCorreccion = comparar({ ventaMesCompleto: 11_640 });
    if (conCorreccion.tipo !== "mismos_dias" || sinCorreccion.tipo !== "mismos_dias") throw new Error();
    expect(conCorreccion.base).toBe(9_600);
    expect(sinCorreccion.base).toBe(9_600);
    expect(aumento(conCorreccion.pct!)).toBe("+5.1%");
    expect(aumento(sinCorreccion.pct!)).toBe("+5.1%");
    // Quitada la corrección, el secundario vuelve a medir contra el mes completo.
    expect(aumento(sinCorreccion.pctMesCompleto!)).toBe("−13.3%");
    // Sin ninguna venta mensual, los mismos días se siguen calculando con las ventas diarias.
    expect(comparar({ ventaMesCompleto: null })).toMatchObject({ tipo: "mismos_dias", base: 9_600, pct: 5.1, pctMesCompleto: null });
  });

  it.each(["02", "03"])("mes %s sin cierres: un solo porcentaje, contra la venta de la tarjeta", (m) => {
    const k = comparar({ mes: `2027-${m}`, mesPasado: `2026-${m}`, meta: 1051, ventaMesCompleto: 1000, ventasDiarias: new Map() });
    expect(k).toEqual({ tipo: "mes", base: 1000, pct: 5.1 });
    const html = pantalla(k, CENTRO, `2027-${m}`);
    expect(html).toContain("+5.1%");
    expect(html).not.toMatch(/mismos días|vs mes completo|vacaciones/);
  });

  it.each([ATELIER, FONAVI])("sede %i, enero a marzo: sin comparación directa, sin verde ni rojo", (businessId) => {
    for (const m of ["01", "02", "03"]) {
      const k = comparar({ businessId, mes: `2027-${m}`, mesPasado: `2026-${m}` });
      expect(k).toEqual({ tipo: "sin_comparacion", motivo: MOTIVO });
      const html = pantalla(k, businessId, `2027-${m}`);
      expect(html).toContain("Sin comparación directa");
      expect(html).toContain(MOTIVO);
      expect(html).not.toMatch(/%|emerald|red-/);
    }
    expect(comparar({ businessId, mes: "2027-04", mesPasado: "2026-04" }).tipo).toBe("mes");
  });

  it("enero 2027 tiene 24 días de atención; febrero no tiene cierres", () => {
    expect(atencionDelMes(CENTRO, "2027-01", cierres)).toEqual({ dias: 24, motivo: "vacaciones" });
    expect(atencionDelMes(CENTRO, "2027-02", cierres)).toBeNull();
  });

  it("faltan ventas diarias: sin base comparable, y dice qué fechas", () => {
    const ventasDiarias = enero();
    ventasDiarias.delete("2026-01-10");
    ventasDiarias.delete("2026-01-20");
    const k = comparar({ ventasDiarias });
    expect(k).toMatchObject({ tipo: "sin_base", faltan: ["2026-01-10", "2026-01-20"] });
    expect(pantalla(k)).toContain("Sin comparación directa");
    expect(pantalla(k)).toContain("10/01, 20/01");
    // Un día que falta dentro del cierre no importa; uno en que la sede no abrió, tampoco.
    expect(comparar({ ventasDiarias, cerradosAnioPasado: new Set(["2026-01-10", "2026-01-20"]) }).tipo).toBe("mismos_dias");
  });

  it("base en cero o sin venta: no divide, dice que no hay comparación", () => {
    const cero = comparar({ ventasDiarias: new Map([...enero()].map(([f]) => [f, 0])) });
    expect(cero).toMatchObject({ tipo: "mismos_dias", base: 0, pct: null });
    expect(pantalla(cero)).toContain("Sin comparación directa");
    expect(pantalla(comparar({ mes: "2027-02", mesPasado: "2026-02", ventaMesCompleto: null }), CENTRO, "2027-02")).toContain("Sin comparación directa");
  });

  it("el lápiz calcula la meta con la misma base que se ve", () => {
    const k = comparar();
    if (k.tipo !== "mismos_dias") throw new Error();
    expect(metaDesdeAumento(k.base, 10)).toBe(10_560);
  });

  it("sin datos configurados (migración sin pegar) compara contra el mes completo, como antes", () => {
    expect(comparar({ cierres: [], sinComparacion: [] })).toMatchObject({ tipo: "mes", base: 12_110 });
    expect(comparar({ businessId: ATELIER, cierres: [], sinComparacion: [] }).tipo).toBe("mes");
  });
});
