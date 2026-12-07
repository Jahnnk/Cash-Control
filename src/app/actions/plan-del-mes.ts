"use server";

/**
 * Plan del mes (7-dic-2026, Sistema de Dirección → Plan del mes) · solo lectura.
 * Junta lo que ya existe: la estructura de costos de hoy de cada sede (getBasePalancas, el promedio de los
 * meses cerrados) y la meta de venta de los próximos meses (lib/metas-ventas-sql.ts). La cuenta vive en lib/plan-del-mes.ts.
 */

import { requireLectura } from "@/lib/session-access";
import { metasDeVentas, claveMeta } from "@/lib/metas-ventas-sql";
import { GRUPO, type Palancas } from "@/lib/palancas";
import { getBasePalancas } from "./palancas";

/** Cuántos meses se pueden planear: el mes en curso y los cinco siguientes. */
const MESES_PLAN = 6;

export type SedePlan = {
  businessId: number;
  sede: string;
  /** La estructura de hoy (promedio de los meses cerrados). null si no hay meses cerrados. */
  hoy: Palancas | null;
  /** Los meses cerrados que se promediaron. */
  mesesBase: string[];
  /** Meta de venta por mes (null = sin meta). */
  metas: Record<string, number | null>;
};

export type DatosPlan = { meses: string[]; mesActual: string; sedes: SedePlan[] };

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
    const metas = await metasDeVentas(sedes.map((s) => s.businessId), meses);
    return {
      ok: true,
      data: {
        meses, mesActual,
        sedes: sedes.map((s) => ({
          businessId: s.businessId, sede: s.sede,
          hoy: s.base?.palancas ?? null, mesesBase: s.base?.meses ?? [],
          metas: Object.fromEntries(meses.map((m) => [m, metas.get(claveMeta(s.businessId, m))?.meta ?? null])),
        })),
      },
    };
  } catch (e) {
    console.error("[getPlanDelMes] failed:", e);
    return { ok: false, error: "No se pudo armar el plan del mes." };
  }
}
