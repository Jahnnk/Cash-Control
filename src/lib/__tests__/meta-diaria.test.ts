import { describe, expect, it } from "vitest";
import { diasAbiertos, esDiaCerrado, metaDiaria } from "@/lib/meta-diaria";

const DIC = [
  { fecha: "2026-12-24", motivo: "Nochebuena: atención solo hasta el mediodía" },
  { fecha: "2026-12-25", motivo: "Navidad: local cerrado" },
  { fecha: "2026-12-31", motivo: "Fin de año: atención solo hasta el mediodía" },
];

describe("meta diaria desde la meta del mes", () => {
  it("solo el día cerrado se descuenta; la media jornada cuenta como abierta", () => {
    expect(diasAbiertos("2026-12", DIC)).toBe(30);
    expect(metaDiaria("2026-12", 30000, DIC)).toEqual({ porDia: 1000, metaMes: 30000, dias: 30 });
  });
  it("los motivos: cerrado sí; corte de luz o cierre a media tarde no", () => {
    expect(esDiaCerrado("Cerrado por vacaciones del equipo")).toBe(true);
    expect(esDiaCerrado("No se atiende")).toBe(true);
    expect(esDiaCerrado("Corte de luz desde las 8 pm hasta el cierre")).toBe(false);
    expect(esDiaCerrado("Cerrado desde las 3 pm")).toBe(false);
    expect(esDiaCerrado("Problemas con la energía eléctrica")).toBe(false);
  });
  it("los días pausados de otro mes no cuentan", () => {
    expect(diasAbiertos("2027-02", DIC)).toBe(28);
  });
  it("antes de diciembre 2026 o sin meta no se calcula", () => {
    expect(metaDiaria("2026-11", 30000, [])).toBeNull();
    expect(metaDiaria("2026-12", null, [])).toBeNull();
  });
});
