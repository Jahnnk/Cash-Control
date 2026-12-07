import { describe, expect, it } from "vitest";
import { diferenciaPuntos, escaleraEbitda, mesesDelAnio, metaEbitdaValida, pasoMensual } from "../escalera-ebitda";

describe("escaleraEbitda", () => {
  it("sube parejo y termina en la meta exacta", () => {
    const e = escaleraEbitda(10, 22, 12);
    expect(e).toHaveLength(12);
    expect(e[0]).toBe(11);
    expect(e[5]).toBe(16);
    expect(e[11]).toBe(22);
    for (let i = 1; i < e.length; i++) expect(e[i]).toBeGreaterThan(e[i - 1]);
  });
  it("parte de un EBITDA negativo", () => {
    const e = escaleraEbitda(-2, 10, 4);
    expect(e).toEqual([1, 4, 7, 10]);
  });
  it("el último escalón es la meta aunque el paso no sea redondo", () => {
    const e = escaleraEbitda(13.3, 30, 12);
    expect(e[0]).toBe(14.7);
    expect(e[11]).toBe(30);
  });
  it("si la partida ya es mayor, baja parejo (no inventa subidas)", () => {
    expect(escaleraEbitda(20, 14, 3)).toEqual([18, 16, 14]);
  });
  it("sin números válidos, vacío", () => {
    expect(escaleraEbitda(NaN, 30)).toEqual([]);
    expect(escaleraEbitda(10, 30, 0)).toEqual([]);
  });
});

describe("ayudas", () => {
  it("paso mensual", () => expect(pasoMensual(12, 30, 12)).toBe(1.5));
  it("meses del año", () => {
    const m = mesesDelAnio(2031);
    expect(m[0]).toBe("2031-01");
    expect(m[11]).toBe("2031-12");
  });
  it("diferencia en puntos", () => {
    expect(diferenciaPuntos(15, 12.4)).toBe(2.6);
    expect(diferenciaPuntos(null, 3)).toBeNull();
  });
  it("valida la meta", () => {
    expect(metaEbitdaValida(16.06)).toBe(16.1);
    expect(metaEbitdaValida(90)).toBeNull();
    expect(metaEbitdaValida("10")).toBeNull();
  });
});

import { escaleraConTemporada } from "../escalera-ebitda";

describe("escaleraConTemporada", () => {
  const base = { partida: 10, metaFinal: 22 }; // pareja: 11 12 13 14 ... 22 (12 meses)
  const vacio = Array<number | null>(12).fill(null);
  it("sin temporada ni piso es la escalera pareja", () => {
    expect(escaleraConTemporada({ ...base, temporada: vacio, piso: vacio })).toEqual(escaleraEbitda(10, 22, 12));
  });
  it("usa la mitad de la temporada: el mes fuerte pide más, el flojo menos", () => {
    const t = [...vacio]; t[2] = 4; t[3] = -6;
    const e = escaleraConTemporada({ ...base, temporada: t, piso: vacio });
    expect(e[2]).toBe(15); // 13 + 2
    expect(e[3]).toBe(11); // 14 − 3
  });
  it("un mes raro no se mueve más que el tope", () => {
    const t = [...vacio]; t[0] = -40;
    expect(escaleraConTemporada({ ...base, temporada: t, piso: vacio, tope: 8 })[0]).toBe(3); // 11 − 8
  });
  it("nunca queda por debajo de lo que la sede ya logró ese mes", () => {
    const p = [...vacio]; p[4] = 25;
    expect(escaleraConTemporada({ ...base, temporada: vacio, piso: p })[4]).toBe(25);
  });
  it("diciembre es siempre la meta final", () => {
    const t = [...vacio]; t[11] = 10; const p = [...vacio]; p[11] = 40;
    expect(escaleraConTemporada({ ...base, temporada: t, piso: p })[11]).toBe(22);
  });
});
