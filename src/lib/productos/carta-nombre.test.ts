import { describe, expect, it } from "vitest";
import { nombreClienteDe } from "@/lib/cotizador/mensaje";
import { archivoDeCarta } from "./carta-archivo";
import { aplicarCartaSistema, type CambioCarta } from "./carta-sistema";
import { claveByte, enlazarCosto, type CostoCarta } from "./costos-carta";

const item = (ref: string, nombre: string, nombreCarta: string | null): CostoCarta => ({ ref, nombre, nombreCarta, categoria: null, costo: 1, precio: 10 });
const cambio = (c: Partial<CambioCarta> & { ref: string }): CambioCarta => ({
  nombre: null, nombreCarta: null, seccion: null, origen: null, categoria: null, precio: null, costo: null, nuevo: false, ...c,
});
const excel = [item("CF-900", "Galleta rellena de prueba - mostrador", "Galleta rellena de prueba (mostrador)"), item("CF-901", "Sanguche X", "Delicia Lunar"), item("CF-902", "Jugo de Lima", "Lima")];

describe("renombrar en la carta", () => {
  it("se lee el nombre nuevo y las ventas de Byte siguen enlazadas con el de antes", () => {
    const l = aplicarCartaSistema(excel, [cambio({ ref: "CF-900", nombreCarta: "Galleta" }), cambio({ ref: "CF-901", nombreCarta: "Otro nombre" })]);
    expect(l.map((i) => i.nombreCarta)).toEqual(["Galleta", "Otro nombre", "Lima"]);
    for (const n of ["GALLETA RELLENA DE PRUEBA - MOSTRADOR", "DELICIA LUNAR", "JUGO DE LIMA", "GALLETA"])
      expect(enlazarCosto(n, l, new Map())?.item.ref).toBe(enlazarCosto(n, excel, new Map())?.item.ref);
    expect(enlazarCosto("DELICIA LUNAR", l, new Map())?.item.ref).toBe("CF-901");
  });
  it("un cambio de precio no cuenta como renombrar", () => {
    expect(aplicarCartaSistema(excel, [cambio({ ref: "CF-900", precio: 12 })])[0].nombreEnlace).toBeUndefined();
  });
  it("un producto creado en el sistema también se renombra sin perder a Byte", () => {
    const l = aplicarCartaSistema(excel, [cambio({ ref: "CF-S900", nuevo: true, nombre: "Waffle Andino", nombreCarta: "Waffle" })]);
    expect(l[3]).toMatchObject({ nombreCarta: "Waffle", nombreEnlace: "Waffle Andino" });
    expect(enlazarCosto("WAFFLE ANDINO", l, new Map())?.item.ref).toBe("CF-S900");
  });
  it("lo archivado sigue archivado al renombrarlo", () => {
    const [p] = aplicarCartaSistema(excel, [cambio({ ref: "CF-900", nombreCarta: "Algo distinto" })]);
    expect(archivoDeCarta(p, [], new Set([claveByte(p.nombre)])).retirado).toBe(true);
  });
  it("el cotizador usa el nombre nuevo, salvo donde la carta usa uno corto", () => {
    const l = aplicarCartaSistema(excel, [cambio({ ref: "CF-900", nombreCarta: "Galleta" }), cambio({ ref: "CF-902", nombreCarta: "Lima fresca" })]);
    expect(nombreClienteDe(l[0])).toBe("Galleta");
    expect(nombreClienteDe(l[2])).toBe("Jugo de Lima");
    expect(nombreClienteDe(excel[0])).toBe("Galleta rellena de prueba");
  });
});
