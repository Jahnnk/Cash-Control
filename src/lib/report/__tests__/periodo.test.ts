import { describe, expect, it } from "vitest";
import { aPeriodo, etiquetaPeriodo, mesesDelRango, rotuloCorto, sumarMeses } from "../periodo";
import { combinarCobertura, evaluarCobertura } from "../cobertura";

describe("Reporte por rango de meses", () => {
  it("cuenta y nombra el periodo", () => {
    expect(mesesDelRango("2026-11", "2027-01")).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(sumarMeses("2026-02", -3)).toBe("2025-11");
    expect(etiquetaPeriodo("2026-09", "2026-11")).toBe("Septiembre a noviembre 2026");
    expect(etiquetaPeriodo("2025-12", "2026-02")).toBe("Diciembre 2025 a febrero 2026");
    expect(rotuloCorto("2026-06", "2026-08")).toBe("jun–ago 26");
    expect(rotuloCorto("2026-06", "2026-06")).toBe("2026-06");
  });

  it("cambia «mes» por «periodo» en los textos", () => {
    expect(aPeriodo("Las ventas cayeron respecto al mes anterior.")).toBe("Las ventas cayeron respecto al periodo anterior.");
    expect(aPeriodo("volver a su promedio de 3 meses")).toBe("volver a su promedio de los 3 periodos previos");
    expect(aPeriodo("vs promedio 3m")).toBe("vs promedio de 3 periodos");
    expect(aPeriodo("LAS 3 DECISIONES DEL PRÓXIMO MES")).toBe("LAS 3 DECISIONES DEL PRÓXIMO PERIODO");
    expect(aPeriodo("Mesas y mesones")).toBe("Mesas y mesones");
  });

  it("junta la cobertura de varios meses: confiable solo si todos lo son", () => {
    const sede = (dias: number) => [{ unitId: 1, unitName: "A", diasConVenta: dias, ultimoGasto: null as string | null }];
    const sep = evaluarCobertura({ month: "2026-09", todayISO: "2026-12-01", sedes: sede(30).map((s) => ({ ...s, ultimoGasto: "2026-09-30" })) });
    const oct = evaluarCobertura({ month: "2026-10", todayISO: "2026-12-01", sedes: sede(20).map((s) => ({ ...s, ultimoGasto: "2026-10-31" })) });
    const c = combinarCobertura([sep, oct], "Septiembre a octubre 2026");
    expect(c.confiable).toBe(false);
    expect(c.sedes[0].diasConVenta).toBe(50);
    expect(c.sedes[0].diasEsperados).toBe(61);
    expect(c.sedes[0].faltante).toMatch(/^octubre de 2026: faltan 11 días/);
    expect(combinarCobertura([sep, sep], "x").confiable).toBe(true);
  });
});
