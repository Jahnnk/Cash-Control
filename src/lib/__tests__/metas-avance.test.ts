import { describe, expect, it } from "vitest";
import { avanceMeta, mesesDelTrimestre, trimestreDe, trimestreMas } from "@/lib/metas-avance";

describe("avanceMeta", () => {
  it("mes en curso al ritmo: verde, falta y necesita por día", () => {
    const a = avanceMeta({ meta: 3000, vendido: 1000, diasDelMes: 30, diaCorte: 10, estado: "en_curso" });
    expect(a.esperadoHoy).toBe(1000);
    expect(a.tono).toBe("bien");
    expect(a.falta).toBe(2000);
    expect(a.diasRestantes).toBe(20);
    expect(a.necesitaPorDia).toBe(100);
    expect(a.proyeccion).toBe(3000);
  });

  it("mes en curso un poco atrás: ámbar; muy atrás: rojo", () => {
    expect(avanceMeta({ meta: 3000, vendido: 960, diasDelMes: 30, diaCorte: 10, estado: "en_curso" }).tono).toBe("ojo");
    expect(avanceMeta({ meta: 3000, vendido: 900, diasDelMes: 30, diaCorte: 10, estado: "en_curso" }).tono).toBe("mal");
  });

  it("sin días cargados no juzga el ritmo", () => {
    const a = avanceMeta({ meta: 3000, vendido: 0, diasDelMes: 31, diaCorte: 0, estado: "en_curso" });
    expect(a.tono).toBe("neutro");
    expect(a.proyeccion).toBeNull();
    expect(a.necesitaPorDia).toBeCloseTo(96.77, 2);
  });

  it("mes terminado: compara con la meta entera, sin ritmo", () => {
    const a = avanceMeta({ meta: 1000, vendido: 1050, diasDelMes: 31, diaCorte: 31, estado: "terminado" });
    expect(a.tono).toBe("bien");
    expect(a.falta).toBe(0);
    expect(a.necesitaPorDia).toBeNull();
    expect(avanceMeta({ meta: 1000, vendido: 900, diasDelMes: 31, diaCorte: 31, estado: "terminado" }).tono).toBe("mal");
  });

  it("sin meta: no hay semáforo, pero sí proyección", () => {
    const a = avanceMeta({ meta: null, vendido: 500, diasDelMes: 30, diaCorte: 5, estado: "en_curso" });
    expect(a.tono).toBe("neutro");
    expect(a.pct).toBeNull();
    expect(a.proyeccion).toBe(3000);
  });

  it("mes que no empieza: solo la meta", () => {
    const a = avanceMeta({ meta: 1000, vendido: 999, diasDelMes: 31, diaCorte: 0, estado: "futuro" });
    expect(a.vendido).toBe(0);
    expect(a.tono).toBe("neutro");
  });
});

describe("trimestres", () => {
  it("meses, trimestre de un mes y vecinos", () => {
    expect(mesesDelTrimestre("2027-1")).toEqual(["2027-01", "2027-02", "2027-03"]);
    expect(mesesDelTrimestre("2027-5")).toBeNull();
    expect(trimestreDe("2026-12")).toBe("2026-4");
    expect(trimestreMas("2026-4", 1)).toBe("2027-1");
    expect(trimestreMas("2027-1", -1)).toBe("2026-4");
  });
});

describe("contra el año pasado", () => {
  it("el % de aumento de la meta, con dos decimales", async () => {
    const { aumentoContra, mismoMesAnioPasado } = await import("@/lib/metas-avance");
    expect(aumentoContra(1150, 1000)).toBe(15);
    expect(aumentoContra(900, 1000)).toBe(-10);
    expect(aumentoContra(2000, 3000)).toBe(-33.33);
    expect(aumentoContra(null, 1000)).toBeNull();
    expect(aumentoContra(1000, 0)).toBeNull();
    expect(mismoMesAnioPasado("2031-01")).toBe("2030-01");
  });
});

describe("metaDesdeAumento (escribir el % y que salga la meta)", () => {
  it("el caso de Centro enero: −10% sobre 39,854.07", async () => {
    const { metaDesdeAumento, aumentoContra } = await import("@/lib/metas-avance");
    const meta = metaDesdeAumento(39854.07, -10);
    expect(meta).toBe(35868.66);
    expect(aumentoContra(meta, 39854.07)).toBe(-10);
  });
  it("sube, se queda igual y casos sin sentido", async () => {
    const { metaDesdeAumento } = await import("@/lib/metas-avance");
    expect(metaDesdeAumento(1000, 15)).toBe(1150);
    expect(metaDesdeAumento(1000, 0)).toBe(1000);
    expect(metaDesdeAumento(1000, -100)).toBeNull();
    expect(metaDesdeAumento(null, 5)).toBeNull();
    expect(metaDesdeAumento(0, 5)).toBeNull();
  });
});
