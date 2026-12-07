"use server";

/**
 * Plan del mes (7-dic-2026, Sistema de Dirección → Plan del mes) · solo lectura.
 * Junta lo que ya existe: la estructura de costos de hoy de cada sede (getBasePalancas, el promedio de los
 * meses cerrados) y la meta de venta de los próximos meses (lib/metas-ventas-sql.ts). La cuenta vive en lib/plan-del-mes.ts.
 */

import { neon } from "@neondatabase/serverless";
import { getSessionRole, requireDireccionTotal, requireLectura } from "@/lib/session-access";
import { metasDeVentas, claveMeta } from "@/lib/metas-ventas-sql";
import { metasEbitda } from "@/lib/metas-ebitda-sql";
import { GRUPO, type Palancas } from "@/lib/palancas";
import { planContraReal, realDelMes, type PlanContraReal, type PlanFijado } from "@/lib/plan-del-mes";
import { planDesdePalancas } from "@/lib/palancas-presupuesto";
import { sugerir } from "@/lib/presupuesto";
import { cifrasDeSedeEnMes, hoyLima } from "@/lib/seis-cifras-sql";
import { getBasePalancas } from "./palancas";
import { getPresupuesto, guardarPresupuesto } from "./presupuesto";
import { guardarMetasVentasPlan } from "./metas-ventas-plan";

const sql = neon(process.env.DATABASE_URL!);
/** Cuántos meses cerrados hacia atrás se muestran en «plan contra real». */
const MESES_HISTORIAL = 6;

/** Cuántos meses se pueden planear: el mes en curso y los doce siguientes (todo el año que viene). */
const MESES_PLAN = 13;

export type SedePlan = {
  businessId: number;
  sede: string;
  /** La estructura de hoy (promedio de los meses cerrados). null si no hay meses cerrados. */
  hoy: Palancas | null;
  /** Los meses cerrados que se promediaron. */
  mesesBase: string[];
  /** Meta de venta por mes (null = sin meta). */
  metas: Record<string, number | null>;
  /** Meta de EBITDA (%) por mes, de Objetivos mensuales (null = sin meta: se eligen los puntos a mano). */
  metasEbitda: Record<string, number | null>;
  /** Categorías con candado (no se recortan) y lo gastado en promedio por categoría en los mismos meses. */
  candados: string[];
  promedio: Record<string, number>;
};

export type FilaHistorial = { businessId: number; sede: string; fijado: PlanFijado; comparacion: PlanContraReal };

export type DatosPlan = {
  meses: string[];
  mesActual: string;
  sedes: SedePlan[];
  /** Planes fijados de los meses que se pueden planear (clave «businessId|mes»). */
  fijados: Record<string, PlanFijado>;
  /** Planes de meses ya terminados contra lo que pasó (el más nuevo primero). */
  historial: FilaHistorial[];
  /** false = falta la tabla plan_mes: se puede simular pero no fijar. */
  guardable: boolean;
  /** false = falta la tabla de candados: valen los de por defecto y no se cambian. */
  candadosGuardables: boolean;
};

type FilaPlan = {
  business_id: number; month: string; ventas: number; variable_pct: number; planilla: number; otros_fijos: number;
  ebitda_meta_pct: number; ebitda_hoy_pct: number | null; puntos: number | null; base_meses: string | null;
  actualizado_por: string | null; actualizado_el: string;
};

async function leerPlanes(desde: string): Promise<{ filas: PlanFijado[]; guardable: boolean }> {
  try {
    const filas = await sql`
      SELECT business_id, month, ventas::float AS ventas, variable_pct::float AS variable_pct, planilla::float AS planilla,
             otros_fijos::float AS otros_fijos, ebitda_meta_pct::float AS ebitda_meta_pct, ebitda_hoy_pct::float AS ebitda_hoy_pct,
             puntos::float AS puntos, base_meses, actualizado_por, actualizado_el::text AS actualizado_el
      FROM plan_mes WHERE month >= ${desde} ORDER BY month DESC` as unknown as FilaPlan[];
    return {
      guardable: true,
      filas: filas.map((f) => ({
        businessId: f.business_id, mes: f.month,
        palancas: { ventas: f.ventas, variablePct: f.variable_pct, planilla: f.planilla, otrosFijos: f.otros_fijos, utilidadPct: 0 },
        metaPct: f.ebitda_meta_pct, hoyPct: f.ebitda_hoy_pct, puntos: f.puntos, baseMeses: f.base_meses,
        actualizadoPor: f.actualizado_por, actualizadoEl: f.actualizado_el,
      })),
    };
  } catch (err) {
    console.error("[plan-del-mes] sin tabla plan_mes:", err);
    return { filas: [], guardable: false };
  }
}

const mesMenos = (mes: string, n: number) => {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 - n, 1));
  return d.toISOString().slice(0, 7);
};

function mesesDesde(mes: string, n: number): string[] {
  let [a, m] = mes.split("-").map(Number);
  return Array.from({ length: n }, () => {
    const out = `${a}-${String(m).padStart(2, "0")}`;
    m++; if (m > 12) { m = 1; a++; }
    return out;
  });
}

export async function getPlanDelMes(): Promise<{ ok: true; data: DatosPlan } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  try {
    const mesActual = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 7);
    const meses = mesesDesde(mesActual, MESES_PLAN);
    const base = await getBasePalancas();
    if (!base.ok) return { ok: false, error: base.error };
    // Se planea por sede (las tres empresas llevan finanzas independientes): el Grupo no entra.
    const sedes = base.data.sedes.filter((s) => s.businessId !== GRUPO);
    const [metas, planes, ebitdas] = await Promise.all([
      metasDeVentas(sedes.map((s) => s.businessId), meses),
      leerPlanes(mesMenos(mesActual, MESES_HISTORIAL)),
      metasEbitda(sedes.map((s) => s.businessId), meses),
    ]);
    const fijados = Object.fromEntries(planes.filas.filter((f) => f.mes >= mesActual).map((f) => [`${f.businessId}|${f.mes}`, f]));
    // Plan contra real: solo meses terminados; el real sale de las mismas seis cifras (variable = costos, fijos = gastos).
    const hoy = hoyLima();
    const pasados = planes.filas.filter((f) => f.mes < mesActual);
    const historial: FilaHistorial[] = await Promise.all(pasados.map(async (f) => {
      const nombre = sedes.find((s) => s.businessId === f.businessId)?.sede ?? "";
      const c = await cifrasDeSedeEnMes(sql as never, f.businessId, nombre, f.mes, hoy);
      const cerrado = c.mesCompleto && c.conResultado && (c.ventas ?? 0) > 0;
      const real = cerrado ? realDelMes({ ventas: c.ventas ?? 0, costos: c.costos, gastos: c.gastos }) : null;
      return { businessId: f.businessId, sede: nombre, fijado: f, comparacion: planContraReal(f, real) };
    }));
    return {
      ok: true,
      data: {
        meses, mesActual, fijados, historial, guardable: planes.guardable, candadosGuardables: base.data.candadosGuardables,
        sedes: sedes.map((s) => ({
          businessId: s.businessId, sede: s.sede,
          hoy: s.base?.palancas ?? null, mesesBase: s.base?.meses ?? [],
          metas: Object.fromEntries(meses.map((m) => [m, metas.get(claveMeta(s.businessId, m))?.meta ?? null])),
          metasEbitda: Object.fromEntries(meses.map((m) => [m, ebitdas.metas.get(`${s.businessId}|${m}`) ?? null])),
          candados: s.candados, promedio: s.promedio,
        })),
      },
    };
  } catch (e) {
    console.error("[getPlanDelMes] failed:", e);
    return { ok: false, error: "No se pudo armar el plan del mes." };
  }
}

export type FijarPlanInput = {
  businessId: number;
  mes: string;
  palancas: { ventas: number; variablePct: number; planilla: number; otrosFijos: number };
  metaPct: number;
  hoyPct: number;
  puntos: number;
  baseMeses: string[];
  /** Cambiar también la meta de venta del mes (la misma del bono). */
  cambiarMeta: boolean;
};

export type ResultadoFijar = {
  /** «borrador» = se guardó el presupuesto como borrador; «aprobado» = ya estaba aprobado y no se tocó. */
  presupuesto: "borrador" | "aprobado";
  /** «cambiada» = la meta de venta pasó a la del plan; «igual» = ya era esa; «sin-cambiar» = se pidió no tocarla. */
  meta: "cambiada" | "igual" | "sin-cambiar";
};

/**
 * Fija el plan de un mes: guarda la foto en plan_mes, baja los costos al presupuesto (borrador, con la mezcla del
 * historial y los candados, igual que «Convertir en presupuesto») y, si se pide, cambia la meta de venta.
 * Un presupuesto ya aprobado no se toca. Solo dirección total; solo el mes en curso o los siguientes.
 */
export async function fijarPlanDelMes(input: FijarPlanInput): Promise<{ ok: true; data: ResultadoFijar } | { ok: false; error: string }> {
  if (!(await requireDireccionTotal())) return { ok: false, error: "Solo dirección puede fijar el plan." };
  const mesActual = hoyLima().slice(0, 7);
  const p = input?.palancas;
  if (![1, 2, 3].includes(input?.businessId)) return { ok: false, error: "Sede inválida." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input?.mes ?? "")) return { ok: false, error: "Mes inválido." };
  if (input.mes < mesActual) return { ok: false, error: "Un mes que ya terminó no se planea." };
  const numeros = [p?.ventas, p?.variablePct, p?.planilla, p?.otrosFijos, input.metaPct, input.hoyPct, input.puntos];
  if (!p || numeros.some((n) => typeof n !== "number" || !Number.isFinite(n))) return { ok: false, error: "Faltan números del plan." };
  if (p.ventas <= 0 || p.ventas >= 10_000_000) return { ok: false, error: "La venta del plan debe ser mayor a cero." };
  if (p.variablePct < 0 || p.variablePct > 100 || p.planilla < 0 || p.otrosFijos < 0) return { ok: false, error: "Los costos del plan no pueden ser negativos." };

  const role = await getSessionRole();
  const quien = role?.kind === "full" ? (role.nombre ?? role.quien) : null;
  try {
    // 1. Presupuesto en borrador (si no está aprobado), con la misma conversión que usaban las palancas del Dashboard.
    const [pres, base] = await Promise.all([getPresupuesto(input.mes, input.businessId), getBasePalancas()]);
    if (!pres.ok) return { ok: false, error: pres.error };
    if (!base.ok) return { ok: false, error: base.error };
    const s = pres.data.sedes[0];
    if (!s) return { ok: false, error: "No encontré esa sede en el presupuesto." };
    let presupuesto: ResultadoFijar["presupuesto"] = "aprobado";
    if (!s.cabecera?.aprobadoEl) {
      const sedeBase = base.data.sedes.find((x) => x.businessId === input.businessId);
      const fijas = Object.fromEntries((sedeBase?.candados ?? []).filter((c) => c !== "PLANILLA").map((c) => [c, sedeBase?.promedio[c] ?? 0]));
      const plan = planDesdePalancas({ ...p, utilidadPct: 0 }, sugerir(s.historial).lineas, { ventaEsperada: s.cabecera?.ventaEsperada ?? null, lineas: s.lineas }, fijas);
      const g = await guardarPresupuesto({ businessId: input.businessId, mes: input.mes, ventaEsperada: plan.ventaEsperada, lineas: plan.lineas });
      if (!g.ok) return { ok: false, error: g.error };
      presupuesto = "borrador";
    }

    // 2. La meta de venta (la misma del bono), solo si se pidió y si cambia.
    let meta: ResultadoFijar["meta"] = "sin-cambiar";
    if (input.cambiarMeta) {
      const ventaMeta = Math.round(p.ventas / 10) * 10;
      const actual = (await metasDeVentas([input.businessId], [input.mes])).get(claveMeta(input.businessId, input.mes));
      if (actual?.fuente === "escrita" && Math.abs(actual.meta - ventaMeta) < 1) meta = "igual";
      else {
        const m = await guardarMetasVentasPlan([{ businessId: input.businessId, month: input.mes, meta: ventaMeta }]);
        if (!m.ok) return { ok: false, error: m.error };
        meta = "cambiada";
      }
    }

    // 3. La foto del plan, con la meta de EBITDA.
    const r2 = (n: number) => Math.round(n * 100) / 100;
    await sql`
      INSERT INTO plan_mes (business_id, month, ventas, variable_pct, planilla, otros_fijos, ebitda_meta_pct, ebitda_hoy_pct, puntos, base_meses, actualizado_por)
      VALUES (${input.businessId}, ${input.mes}, ${r2(p.ventas)}, ${r2(p.variablePct)}, ${r2(p.planilla)}, ${r2(p.otrosFijos)},
              ${r2(input.metaPct)}, ${r2(input.hoyPct)}, ${r2(input.puntos)}, ${(input.baseMeses ?? []).join(",")}, ${quien})
      ON CONFLICT (business_id, month) DO UPDATE SET ventas = EXCLUDED.ventas, variable_pct = EXCLUDED.variable_pct,
        planilla = EXCLUDED.planilla, otros_fijos = EXCLUDED.otros_fijos, ebitda_meta_pct = EXCLUDED.ebitda_meta_pct,
        ebitda_hoy_pct = EXCLUDED.ebitda_hoy_pct, puntos = EXCLUDED.puntos, base_meses = EXCLUDED.base_meses,
        actualizado_por = EXCLUDED.actualizado_por, actualizado_el = now()`;
    return { ok: true, data: { presupuesto, meta } };
  } catch (e) {
    console.error("[fijarPlanDelMes] failed:", e);
    return { ok: false, error: "No se pudo fijar el plan." };
  }
}
