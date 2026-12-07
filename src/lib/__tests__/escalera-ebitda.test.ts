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

