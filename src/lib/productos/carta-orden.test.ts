import { describe, expect, it } from "vitest";
import { limpiarOrden, ordenarSeccion, validarOrden } from "./carta-orden";

const p = (ref: string, nombre: string) => ({ ref, nombre });
const refs = (ls: { ref: string }[]) => ls.map((l) => l.ref);

describe("ordenarSeccion", () => {
  const lineas = [p("3", "Latte"), p("1", "Americano"), p("2", "Éclair")];
  it("sin orden guardado: por nombre, como siempre", () => {
    expect(refs(ordenarSeccion(lineas, undefined))).toEqual(["1", "2", "3"]);
  });
  it("con orden guardado: el de Jahnn, sin tocar la lista original", () => {
    expect(refs(ordenarSeccion(lineas, ["3", "1", "2"]))).toEqual(["3", "1", "2"]);
    expect(refs(lineas)).toEqual(["3", "1", "2"]);
    expect(refs(ordenarSeccion(lineas, ["2", "3", "1"]))).toEqual(["2", "3", "1"]);
  });
  it("lo nuevo va al final, por nombre; lo que ya no está no estorba", () => {
    expect(refs(ordenarSeccion([...lineas, p("9", "Affogato")], ["3", "retirado", "1"]))).toEqual(["3", "1", "9", "2"]);
  });
});

describe("validarOrden", () => {
  it("acepta una lista de productos sin repetir", () => {
    expect(validarOrden("Postres", ["a", "b"])).toEqual({ seccion: "Postres", refs: ["a", "b"] });
  });
  it("rechaza lo vacío, lo repetido, lo que no es texto y lo demasiado largo", () => {
    for (const [s, r] of [["", ["a"]], [null, ["a"]], ["x".repeat(61), ["a"]], ["P", []], ["P", ["a", "a"]], ["P", ["a", 2]], ["P", [" "]], ["P", "a"], ["P", Array.from({ length: 301 }, (_, i) => `r${i}`)]] as [unknown, unknown][]) {
      expect(validarOrden(s, r)).toBeNull();
    }
  });
});

describe("limpiarOrden", () => {
  it("se queda solo con las secciones bien formadas", () => {
    expect(limpiarOrden({ Postres: ["a", "b"], Jugos: "x", Extras: [1] })).toEqual({ Postres: ["a", "b"] });
    for (const v of [null, undefined, [], "x", 3]) expect(limpiarOrden(v)).toEqual({});
  });
});
