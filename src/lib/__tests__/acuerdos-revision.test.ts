import { describe, expect, it } from "vitest";
import { alertaDe, avancePorEstado, cajaDe, ordenAcuerdos, puede, type AcuerdoIndicador } from "@/lib/acuerdos";

const base = { responsableClave: "u:1", creadoPorClave: "jahnn", apoyoClaves: [] as string[] };
const dir = { clave: "jahnn", tipo: "direccion" as const };
const resp = { clave: "u:1", tipo: "admin" as const };
const equipo = { clave: "u:9", tipo: "equipo" as const };

describe("Revisión de lo entregado (5-dic-2026)", () => {
  it("solo la dirección revisa, y solo lo que está Por revisar", () => {
    expect(puede(dir, { ...base, estado: "por_confirmar" }, "revisar")).toBe(true);
    expect(puede(resp, { ...base, estado: "por_confirmar" }, "revisar")).toBe(false);
    expect(puede(equipo, { ...base, estado: "por_confirmar" }, "revisar")).toBe(false);
    expect(puede(dir, { ...base, estado: "en_proceso" }, "revisar")).toBe(false);
  });
  it("el responsable puede retirar su entrega, pero no reabrir lo ya aprobado", () => {
    expect(puede(resp, { ...base, estado: "por_confirmar" }, "avanzar")).toBe(true);
    expect(puede(resp, { ...base, estado: "cumplido" }, "avanzar")).toBe(false);
    expect(puede(dir, { ...base, estado: "cumplido" }, "avanzar")).toBe(true);
  });
  it("lo entregado no vence ni se juzga mientras espera la revisión", () => {
    const a: AcuerdoIndicador = { estado: "por_confirmar", fechaLimite: "2026-12-01", tarde: false, area: "calidad", responsableClave: "u:1", responsableNombre: "X" };
    expect(cajaDe(a, "2026-12-05")).toBe("en_plazo");
    expect(alertaDe(a, "2026-12-05")).toBeNull();
  });
  it("una tarea devuelta avisa «Devuelta» (vencido sigue primero)", () => {
    expect(alertaDe({ estado: "en_proceso", fechaLimite: "2026-12-10", devuelto: true }, "2026-12-05")).toBe("devuelto");
    expect(alertaDe({ estado: "en_proceso", fechaLimite: "2026-12-01", devuelto: true }, "2026-12-05")).toBe("vencido");
  });
  it("Por revisar va después de lo vencido y antes de lo abierto", () => {
    const l = [
      { id: 1, estado: "en_proceso" as const, fechaLimite: "2026-12-09" },
      { id: 2, estado: "por_confirmar" as const, fechaLimite: "2026-12-09" },
      { id: 3, estado: "pendiente" as const, fechaLimite: "2026-12-01" },
    ];
    expect(ordenAcuerdos(l, "2026-12-05").map((a) => a.id)).toEqual([3, 2, 1]);
  });
  it("el avance cuenta lo Por revisar aparte de lo Hecho", () => {
    const av = avancePorEstado([{ estado: "por_confirmar", fechaLimite: "2026-12-04" }, { estado: "cumplido", fechaLimite: "2026-12-04" }], "2026-12-05");
    expect(av.conteo.por_confirmar).toBe(1);
    expect(av.pctCumplido).toBe(50);
  });
});
