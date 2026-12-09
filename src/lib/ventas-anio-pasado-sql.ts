/**
 * Venta del año pasado escrita a mano · LECTURA (servidor). 7-dic-2026.
 *
 * Solo llena el hueco cuando Byte no tiene la venta de un mes: Atelier y Fonavi eran una sola
 * empresa hasta marzo 2026, así que esos meses guardan un ESTIMADO por sede (la cifra conjunta
 * y el reparto están en `nota`). Desde el 9-dic-2026 también guarda las correcciones que
 * Jahnn escribe en Objetivos: la cifra a mano MANDA sobre Byte (borrarla = volver a Byte).
 * Tabla: scripts/migrations/2026-12-07-ventas-anio-pasado.sql.
 */

import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

export type VentaManual = { monto: number; estimado: boolean; nota: string | null };

/** «businessId|mes» → venta escrita a mano. Vacío si la tabla no existe. */
export async function ventasAnioPasadoManual(ids: number[], meses: string[]): Promise<Map<string, VentaManual>> {
  const out = new Map<string, VentaManual>();
  if (ids.length === 0 || meses.length === 0) return out;
  const filas = await (sql`
    SELECT business_id, month AS mes, monto::float AS monto, estimado, nota FROM ventas_anio_pasado_manual
    WHERE business_id = ANY(${ids}) AND month = ANY(${meses})
  ` as unknown as Promise<{ business_id: number; mes: string; monto: number; estimado: boolean; nota: string | null }[]>).catch((err) => {
    console.error("[ventasAnioPasadoManual] sin tabla:", err);
    return [];
  });
  for (const f of filas) out.set(`${f.business_id}|${f.mes}`, { monto: f.monto, estimado: f.estimado, nota: f.nota });
  return out;
}
