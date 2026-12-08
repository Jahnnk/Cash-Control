/**
 * Metas de EBITDA por sede y mes · LECTURA (servidor). 7-dic-2026, Sistema de Dirección → Objetivos mensuales.
 * Tabla: scripts/migrations/2026-12-07-metas-ebitda.sql. La escalera se calcula en lib/escalera-ebitda.ts.
 */

import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

/**
 * «businessId|mes» → meta de EBITDA (%) y, si la tiene, de margen bruto (%) (columna del 8-dic-2026,
 * scripts/migrations/2026-12-08-metas-margen-bruto.sql). Vacío si la tabla no existe.
 */
export async function metasEbitda(ids: number[], meses: string[]): Promise<{ metas: Map<string, number>; margenes: Map<string, number>; guardable: boolean }> {
  const metas = new Map<string, number>();
  const margenes = new Map<string, number>();
  if (ids.length === 0 || meses.length === 0) return { metas, margenes, guardable: true };
  try {
    const filas = await (sql`
      SELECT business_id, month AS mes, ebitda_pct::float AS pct, margen_bruto_pct::float AS margen FROM metas_ebitda
      WHERE business_id = ANY(${ids}) AND month = ANY(${meses})
    ` as unknown as Promise<{ business_id: number; mes: string; pct: number; margen: number | null }[]>);
    for (const f of filas) {
      metas.set(`${f.business_id}|${f.mes}`, f.pct);
      if (f.margen !== null) margenes.set(`${f.business_id}|${f.mes}`, f.margen);
    }
    return { metas, margenes, guardable: true };
  } catch (err) {
    console.error("[metasEbitda] sin tabla:", err);
    return { metas, margenes, guardable: false };
  }
}
