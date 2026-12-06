/**
 * La meta de ventas de una sede en un mes · LECTURA (servidor). Una sola regla para el Dashboard
 * y Sistema de Dirección → Metas (6-dic-2026, Jahnn: «la meta de empresa es la misma que la del bono»):
 *   1. la meta que escribió dirección (incentive_sales_plan, la misma que usa el bono);
 *   2. si no hay, la venta esperada del presupuesto APROBADO;
 *   3. si tampoco, no hay meta.
 * El bono, sin meta escrita, sigue con su promedio automático (breakeven.ts): eso no cambia aquí.
 */

import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

export type FuenteMeta = "escrita" | "presupuesto";
export type MetaDelMes = { meta: number; fuente: FuenteMeta };

/** businessId → mes → meta. Solo trae lo que existe. */
export async function metasDeVentas(ids: number[], meses: string[]): Promise<Map<string, MetaDelMes>> {
  const out = new Map<string, MetaDelMes>();
  if (ids.length === 0 || meses.length === 0) return out;
  const [escritas, presupuestos] = await Promise.all([
    (sql`
      SELECT business_id, month AS mes, meta::float AS meta FROM incentive_sales_plan
      WHERE business_id = ANY(${ids}) AND month = ANY(${meses})
    ` as unknown as Promise<{ business_id: number; mes: string; meta: number }[]>).catch((err) => {
      console.error("[metasDeVentas] sin tabla de metas planificadas:", err);
      return [];
    }),
    sql`
      SELECT business_id, mes, venta_esperada::float AS meta FROM presupuesto_mes
      WHERE business_id = ANY(${ids}) AND mes = ANY(${meses}) AND aprobado_el IS NOT NULL AND venta_esperada > 0
    ` as unknown as Promise<{ business_id: number; mes: string; meta: number }[]>,
  ]);
  for (const p of presupuestos) out.set(claveMeta(p.business_id, p.mes), { meta: p.meta, fuente: "presupuesto" });
  for (const e of escritas) out.set(claveMeta(e.business_id, e.mes), { meta: e.meta, fuente: "escrita" });
  return out;
}

export const claveMeta = (businessId: number, mes: string) => `${businessId}|${mes}`;
