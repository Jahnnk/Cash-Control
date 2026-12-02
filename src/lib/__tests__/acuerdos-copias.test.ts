import { describe, expect, it } from "vitest";
import { MAX_RESPONSABLES, responsablesDeCopias } from "@/lib/acuerdos";

describe("responsablesDeCopias (la misma tarea para varias personas)", () => {
  const claves = new Set(["jahnn", "u:1", "u:2", "u:3"]);
  it("pone primero al principal y suma a los demás sin repetir", () => {
    expect(responsablesDeCopias("u:1", ["u:2", "u:1", "u:2"], claves)).toEqual(["u:1", "u:2"]);
  });
  it("ignora claves que no existen", () => {
    expect(responsablesDeCopias("u:1", ["u:9", "u:3"], claves)).toEqual(["u:1", "u:3"]);
  });
  it("sin otros, solo el principal", () => {
    expect(responsablesDeCopias("jahnn", undefined, claves)).toEqual(["jahnn"]);
  });
  it("respeta el tope", () => {
    const muchas = Array.from({ length: 20 }, (_, i) => `u:${i}`);
    expect(responsablesDeCopias("u:0", muchas, new Set(muchas))).toHaveLength(MAX_RESPONSABLES);
  });
});
