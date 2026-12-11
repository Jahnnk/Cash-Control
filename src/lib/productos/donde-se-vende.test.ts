import { describe, expect, it } from "vitest";
import { aplicarDondeSeVende } from "./carta-sistema";
import { armarCarta } from "./carta-menu";
import type { CostoCarta } from "./costos-carta";

// Datos inventados (el repo es público).
const item = (ref: string, seccion: string | null, enCarta: boolean | null): CostoCarta =>
  ({ ref, nombre: ref, nombreCarta: null, categoria: null, origen: "Atelier", seccion, enCarta, precio: 5, costo: 2, insumos: null, desglose: null }) as CostoCarta;

describe("aplicarDondeSeVende", () => {
  it("solo mostrador saca de la carta de mesa aunque tenga sección; sin fila no cambia", () => {
    const l = aplicarDondeSeVende([item("A", "Bollería", true), item("B", "Postres", true)], [{ ref: "A", soloMostrador: true }]);
    expect(l.map((x) => x.enCarta)).toEqual([false, true]);
  });

  it("armarCarta deja lo de solo mostrador en «fuera» con su sección", () => {
    const productos = aplicarDondeSeVende([item("A", "Bollería", true), item("B", "Bollería", true)], [{ ref: "A", soloMostrador: true }])
      .map((c) => ({ ref: c.ref, nombre: c.nombre, seccion: c.seccion, origen: c.origen, enCarta: c.enCarta, precio: c.precio, costo: c.costo, retirado: false }));
    const r = armarCarta(productos as unknown as Parameters<typeof armarCarta>[0], undefined);
    expect(r.fuera.map((l) => [l.ref, l.seccion])).toEqual([["A", "Bollería"]]);
    expect(r.secciones.flatMap((s) => s.lineas.map((l) => l.ref))).toEqual(["B"]);
  });
});

describe("De temporada", () => {
  it("con meses queda fuera de la carta impresa y en su propio bloque; fuera de temporada no se juzga", () => {
    const [c] = aplicarDondeSeVende([item("T", "Postres", true)], [{ ref: "T", soloMostrador: false, temporada: [12] }]);
    expect(c).toMatchObject({ enCarta: false, temporada: [12] });
    const p = { ref: "T", nombre: "T", seccion: "Postres", origen: "Cafetería", enCarta: false, precio: 9, costoInsumos: 3, retirado: false, vendido: false, parteAtelier: 0, temporada: [12] };
    const enMes = armarCarta([{ ...p, fueraDeTemporada: false }], new Map());
    const fuera = armarCarta([{ ...p, fueraDeTemporada: true }], new Map());
    expect(enMes.temporada.map((l) => l.ref)).toEqual(["T"]);
    expect(enMes.fuera).toEqual([]);
    expect(enMes.secciones).toEqual([]);
    expect(fuera.temporada[0].veredicto).toBe("temporada");
  });
});
