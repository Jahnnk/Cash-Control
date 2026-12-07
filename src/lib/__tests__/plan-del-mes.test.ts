import { describe, expect, it } from "vitest";
import { aplicarMezcla, planDelMes, repartir, resultadoMezcla, SIN_MEZCLA } from "@/lib/plan-del-mes";
import type { Palancas } from "@/lib/palancas";

// Números inventados: el repo es público. Venta 10,000 · variable 50% · fijos 4,000 → EBITDA 10%.
const hoy: Palancas = { ventas: 10000, variablePct: 50, planilla: 3000, otrosFijos: 1000, utilidadPct: 0 };

describe("plan del mes", () => {
  it("+3 puntos sobre hoy: tres caminos en soles", () => {
    const p = planDelMes(hoy, 10000, 3);
    expect(p.hoyPct).toBe(10);
    expect(p.metaPct).toBe(13);
    expect(p.yaLlega).toBe(false);
    const [v, c, f] = p.caminos;
    expect(v.soles).toBeCloseTo(4000 / 0.37 - 10000, 1); // 810.81
    expect(c.puntos).toBe(3);
    expect(c.soles).toBe(300);
    expect(f.soles).toBe(300);
    expect(f.tocaPlanilla).toBe(false);
  });
  it("el mes parte de su propia venta con la estructura de hoy", () => {
    const p = planDelMes(hoy, 8000, 3);
    expect(p.lecturaPartida.ebitdaPct).toBe(0); // 8000 × 50% − 4000
    expect(p.metaPct).toBe(13);
    expect(p.caminos[2].tocaPlanilla).toBe(true); // hace falta recortar 2,960 y los otros fijos son 1,000
  });
  it("la mezcla baja primero los otros fijos y luego la planilla", () => {
    const m = aplicarMezcla(hoy, { ventasMas: 0, variableMenos: 0, fijosMenos: 1500 });
    expect(m.otrosFijos).toBe(0);
    expect(m.planilla).toBe(2500);
  });
  it("el reparto sugerido llega a la meta", () => {
    const p = planDelMes(hoy, 10000, 3);
    const m = repartir(p);
    expect(m.variableMenos).toBe(1);
    expect(m.fijosMenos).toBe(100);
    expect(resultadoMezcla(p, m).llega).toBe(true);
    expect(resultadoMezcla(p, SIN_MEZCLA).faltan).toBe(3);
  });
  it("si ya llega, no se mueve nada", () => {
    const p = planDelMes(hoy, 20000, 3);
    expect(p.yaLlega).toBe(true);
    expect(repartir(p)).toEqual(SIN_MEZCLA);
  });
});

describe("plan fijado contra el real", () => {
  it("compara el EBITDA real contra la meta", async () => {
    const { planContraReal, realDelMes } = await import("@/lib/plan-del-mes");
    const fijado = { businessId: 2, mes: "2030-05", palancas: hoy, metaPct: 13, hoyPct: 10, puntos: 3, baseMeses: null, actualizadoPor: null, actualizadoEl: "" };
    const real = realDelMes({ ventas: 11000, costos: 5390, gastos: 4100 })!; // EBITDA 1,510 = 13.7%
    expect(real.ebitdaPct).toBe(13.7);
    expect(real.variablePct).toBe(49);
    const c = planContraReal(fijado, real);
    expect(c.plan.ebitdaPct).toBe(10);
    expect(c.llego).toBe(true);
    expect(c.diferenciaPuntos).toBe(0.7);
    expect(planContraReal(fijado, null).llego).toBeNull();
    expect(realDelMes({ ventas: 0, costos: 0, gastos: 100 })).toBeNull();
  });
});

describe("candados", () => {
  it("lo que tiene candado no se recorta", async () => {
    const { planDelMes, resultadoMezcla } = await import("@/lib/plan-del-mes");
    // Planilla (3,000) con candado y 600 de los otros fijos también: solo 400 se pueden recortar.
    const p = planDelMes(hoy, 10000, 3, { planilla: 3000, otros: 600 });
    expect(p.fijosLibres).toBe(400);
    expect(p.caminos[2].soles).toBe(300); // +3 puntos = 300: alcanza con los 400 libres
    expect(p.caminos[2].tocaPlanilla).toBe(false);
    expect(planDelMes(hoy, 10000, 6, { planilla: 3000, otros: 600 }).caminos[2].soles).toBeNull(); // 600 > 400
    // La perilla no baja de lo que tiene candado.
    const r = resultadoMezcla(p, { ventasMas: 0, variableMenos: 0, fijosMenos: 900 });
    expect(r.palancas.planilla).toBe(3000);
    expect(r.palancas.otrosFijos).toBe(600);
  });
});
