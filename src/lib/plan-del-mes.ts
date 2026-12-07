/**
 * Plan del mes · MOTOR (puro). Pedido de Jahnn (7-dic-2026): «si al mes siguiente quiero +3% de rentabilidad,
 * ¿cuánto necesito vender y cuánto bajar mis costos variables o fijos?».
 *
 * «+3% de rentabilidad» = 3 PUNTOS más de EBITDA sobre el de hoy (ej. 13.3% → 16.3%).
 *   · Hoy = el EBITDA % del promedio de los últimos meses cerrados (lib/palancas.ts → baseDePalancas).
 *   · El mes del plan parte de su meta de venta (si existe) con la estructura de costos de hoy.
 * Fase 1: solo simula. No guarda nada. Las cuentas son las de lib/palancas.ts (simular, paraLlegar).
 */

import { paraLlegar, simular, type Lectura, type Palancas } from "./palancas";

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Cuánto se mueve cada palanca contra el punto de partida del mes. */
export type Mezcla = {
  /** Soles de venta de más. */
  ventasMas: number;
  /** Puntos de costo variable de menos (ej. 1.5 = de 49.1% a 47.6%). */
  variableMenos: number;
  /** Soles de costos fijos de menos. */
  fijosMenos: number;
};

export const SIN_MEZCLA: Mezcla = { ventasMas: 0, variableMenos: 0, fijosMenos: 0 };

/** Un camino de una sola palanca, en soles para que se entienda. null = con esa palanca sola no se llega. */
export type CaminoPlan = {
  palanca: "ventas" | "variable" | "fijos";
  /** Soles que hay que mover al mes (venta de más, o costo de menos). */
  soles: number | null;
  /** Puntos de costo variable (solo «variable»). */
  puntos: number | null;
  /** Solo «fijos»: el recorte no alcanza con los otros fijos y toca la planilla. */
  tocaPlanilla: boolean;
};

/** Lo que no se recorta por los candados (lib/candados.ts): planilla y otros fijos, en soles al mes. */
export type PisoFijos = { planilla: number; otros: number };
export const SIN_PISO: PisoFijos = { planilla: 0, otros: 0 };

export type PlanDelMes = {
  /** Lo mínimo de fijos por los candados. */
  piso: PisoFijos;
  /** Soles de fijos que se pueden recortar como máximo (lo que no tiene candado). */
  fijosLibres: number;
  /** EBITDA % de hoy (promedio de los meses cerrados). */
  hoyPct: number;
  metaPct: number;
  /** El mes antes de mover nada: venta del mes con la estructura de hoy. */
  partida: Palancas;
  lecturaPartida: Lectura;
  /** true = el mes ya llega a la meta sin mover nada. */
  yaLlega: boolean;
  caminos: CaminoPlan[];
};

/** Las palancas del mes: la estructura de hoy (costo variable %, planilla, otros fijos) con la venta del mes. */
export function partidaDelMes(hoy: Palancas, ventasMes: number): Palancas {
  return { ...hoy, ventas: r2(Math.max(0, ventasMes)) };
}

export function planDelMes(hoy: Palancas, ventasMes: number, puntos: number, piso: PisoFijos = SIN_PISO): PlanDelMes {
  const hoyPct = simular(hoy).ebitdaPct;
  const metaPct = r1(hoyPct + puntos);
  const partida = partidaDelMes(hoy, ventasMes);
  const lecturaPartida = simular(partida);
  const yaLlega = lecturaPartida.ebitdaPct >= metaPct;
  const pisoP = Math.min(Math.max(0, piso.planilla), Math.max(0, partida.planilla));
  const pisoO = Math.min(Math.max(0, piso.otros), Math.max(0, partida.otrosFijos));
  const libresOtros = Math.max(0, partida.otrosFijos - pisoO);
  const fijosLibres = r2(Math.max(0, partida.planilla - pisoP) + libresOtros);
  const [v, c, f] = paraLlegar(partida, metaPct, pisoP + pisoO);
  const caminos: CaminoPlan[] = [
    { palanca: "ventas", soles: v.cambio === null ? null : r2(Math.max(0, v.cambio)), puntos: null, tocaPlanilla: false },
    {
      palanca: "variable",
      soles: c.cambio === null ? null : r2(Math.max(0, -c.cambio) * partida.ventas / 100),
      puntos: c.cambio === null ? null : r1(Math.max(0, -c.cambio)),
      tocaPlanilla: false,
    },
    {
      palanca: "fijos",
      soles: f.cambio === null ? null : r2(Math.max(0, -f.cambio)),
      puntos: null,
      tocaPlanilla: f.cambio !== null && -f.cambio > libresOtros + 0.5,
    },
  ];
  return { piso: { planilla: pisoP, otros: pisoO }, fijosLibres, hoyPct, metaPct, partida, lecturaPartida, yaLlega, caminos };
}

/**
 * Las palancas del mes con la mezcla aplicada. Los fijos bajan primero de «otros fijos» y después de la planilla,
 * sin tocar lo que tiene candado.
 */
export function aplicarMezcla(partida: Palancas, m: Mezcla, piso: PisoFijos = SIN_PISO): Palancas {
  const libresOtros = Math.max(0, partida.otrosFijos - Math.max(0, piso.otros));
  const libresPlanilla = Math.max(0, partida.planilla - Math.max(0, piso.planilla));
  const fijosMenos = Math.min(Math.max(0, m.fijosMenos), libresOtros + libresPlanilla);
  const deOtros = Math.min(fijosMenos, libresOtros);
  return {
    ...partida,
    ventas: r2(partida.ventas + m.ventasMas),
    variablePct: r1(partida.variablePct - m.variableMenos),
    otrosFijos: r2(partida.otrosFijos - deOtros),
    planilla: r2(partida.planilla - (fijosMenos - deOtros)),
  };
}

export type ResultadoMezcla = { palancas: Palancas; lectura: Lectura; llega: boolean; /** Puntos que faltan (0 si llega). */ faltan: number };

export function resultadoMezcla(plan: PlanDelMes, m: Mezcla): ResultadoMezcla {
  const palancas = aplicarMezcla(plan.partida, m, plan.piso);
  const lectura = simular(palancas);
  // Con 0.1 punto de tolerancia: las perillas redondean.
  const llega = lectura.ebitdaPct >= plan.metaPct - 0.1;
  return { palancas, lectura, llega, faltan: llega ? 0 : r1(plan.metaPct - lectura.ebitdaPct) };
}

/**
 * Un reparto sugerido: el costo variable y los fijos ponen un tercio de los puntos que faltan cada uno,
 * y la venta pone el resto. Sin puntos que faltan, no se mueve nada.
 */
export function repartir(plan: PlanDelMes): Mezcla {
  if (plan.yaLlega) return SIN_MEZCLA;
  const faltan = plan.metaPct - plan.lecturaPartida.ebitdaPct;
  const tercio = faltan / 3;
  const variableMenos = r1(tercio);
  const fijosMenos = r2(Math.min((tercio / 100) * plan.partida.ventas, plan.fijosLibres));
  const ajustada = aplicarMezcla(plan.partida, { ventasMas: 0, variableMenos, fijosMenos }, plan.piso);
  const [v] = paraLlegar(ajustada, plan.metaPct);
  const ventasMas = v.cambio === null ? 0 : Math.max(0, Math.ceil(v.cambio / 10) * 10);
  return { ventasMas, variableMenos, fijosMenos: Math.floor(fijosMenos / 10) * 10 };
}

// ─────────────── Fase 2 · plan fijado contra el real (7-dic-2026) ───────────────

/** La foto que se guarda al fijar un plan (tabla plan_mes). */
export type PlanFijado = {
  businessId: number;
  mes: string;
  palancas: Palancas;
  metaPct: number;
  hoyPct: number | null;
  puntos: number | null;
  baseMeses: string | null;
  actualizadoPor: string | null;
  actualizadoEl: string;
};

/** Lo que pasó en un mes cerrado, con las mismas cuentas de las palancas: variable = costos, fijos = gastos. */
export type RealMes = { ventas: number; variablePct: number; fijos: number; ebitda: number; ebitdaPct: number };

export function realDelMes(c: { ventas: number; costos: number; gastos: number }): RealMes | null {
  if (!(c.ventas > 0)) return null;
  const ebitda = r2(c.ventas - c.costos - c.gastos);
  return { ventas: r2(c.ventas), variablePct: r1((c.costos / c.ventas) * 100), fijos: r2(c.gastos), ebitda, ebitdaPct: r1((ebitda / c.ventas) * 100) };
}

export type PlanContraReal = {
  plan: { ventas: number; variablePct: number; fijos: number; ebitda: number; ebitdaPct: number };
  real: RealMes | null;
  /** true = llegó a la meta de EBITDA (null si el mes no cerró). */
  llego: boolean | null;
  /** Puntos de EBITDA: real − meta (null si el mes no cerró). */
  diferenciaPuntos: number | null;
};

export function planContraReal(f: PlanFijado, real: RealMes | null): PlanContraReal {
  const l = simular(f.palancas);
  const plan = { ventas: f.palancas.ventas, variablePct: f.palancas.variablePct, fijos: l.fijos, ebitda: l.ebitda, ebitdaPct: l.ebitdaPct };
  if (!real) return { plan, real: null, llego: null, diferenciaPuntos: null };
  const diferenciaPuntos = r1(real.ebitdaPct - f.metaPct);
  return { plan, real, llego: diferenciaPuntos >= -0.1, diferenciaPuntos };
}
