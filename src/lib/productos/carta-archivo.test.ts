import { describe, expect, it } from "vitest";
import { archivoDeCarta, claveCarta } from "./carta-archivo";
import { claveByte } from "./costos-carta";

const p = { ref: "CF-001", nombre: "Galleta de Prueba" };
const b = (nombre: string, archivado: boolean) => ({ clave: claveByte(nombre), archivado });

describe("archivoDeCarta", () => {
  it("sin ventas recientes: se archiva por su ref", () => {
    expect(archivoDeCarta(p, [], new Set())).toEqual({ retirado: false, claves: [] });
    expect(archivoDeCarta(p, [], new Set(["carta:CF-001"]))).toEqual({ retirado: true, claves: ["carta:CF-001"] });
    expect(archivoDeCarta(p, [], new Set(["carta:CF-0011"])).retirado).toBe(false);
  });
  it("lo archivado antes por su nombre no vuelve a la carta cuando pasan 3 meses sin ventas", () => {
    expect(archivoDeCarta(p, [], new Set([claveByte("GALLETA DE PRUEBA")])).retirado).toBe(true);
  });
  it("archivar la marca vieja no saca el renglón que hoy se llama distinto en la carta", () => {
    const arch = new Set([claveByte("AGUA VIEJA"), claveByte("TORTA X - PORCIÓN")]);
    expect(archivoDeCarta({ ref: "CF-111", nombre: "Agua Vieja", nombreCarta: "Agua Mineral" }, [], arch).retirado).toBe(false);
    expect(archivoDeCarta({ ref: "MN-013", nombre: "Torta X Porción", nombreCarta: "Torta X" }, [], arch).retirado).toBe(true);
  });
  it("dos productos con el mismo nombre de carta no se archivan juntos", () => {
    const arch = new Set(["carta:CF-022"]);
    expect(archivoDeCarta({ ref: "CF-022", nombre: "Batido de Papaya" }, [], arch).retirado).toBe(true);
    expect(archivoDeCarta({ ref: "MN-071", nombre: "Jugo Papaya" }, [], arch).retirado).toBe(false);
  });
  it("con ventas recientes deciden sus nombres de Byte; si vuelve a venderse con otro nombre, vuelve", () => {
    const arch = new Set(["carta:CF-001", claveByte("GALLETA")]);
    expect(archivoDeCarta(p, [b("GALLETA", true)], arch)).toEqual({ retirado: true, claves: [claveByte("GALLETA"), "carta:CF-001"] });
    expect(archivoDeCarta(p, [b("GALLETA", true), b("GALLETA NUEVA", false)], arch).retirado).toBe(false);
  });
});

describe("claveCarta", () => {
  it("solo acepta refs de la carta", () => {
    for (const r of ["CF-011", "AT-S006", "AT-101a", "MN-077"]) expect(claveCarta(r)).toBe(`carta:${r}`);
    for (const r of ["", "x", null, 3, "CF-1'; --", "atelier:x"]) expect(claveCarta(r)).toBeNull();
  });
});
