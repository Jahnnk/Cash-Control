/**
 * Los cierres de cada sede y los meses sin comparación directa · LECTURA (servidor). 23-dic-2026.
 * Tablas: scripts/migrations/2026-12-23-cierres-y-comparacion.sql.
 * Si las tablas todavía no existen, devuelve listas vacías y la pantalla compara contra el mes completo, como antes.
 */

import { neon } from "@neondatabase/serverless";
import type { CierreSede, SinComparacion } from "@/lib/comparacion-ventas";
import { esDiaCerrado } from "@/lib/meta-diaria";

const sql = neon(process.env.DATABASE_URL!);

/** Solo perdona «la tabla no existe». Otro error se muestra: un % equivocado sin aviso es peor. */
function vacioSiNoHayTabla(err: unknown): [] {
  if ((err as { code?: string } | null)?.code === "42P01") return [];
  throw err;
}

export async function datosComparacion(ids: number[], meses: string[], mesesPasados: string[]): Promise<{
  cierres: CierreSede[];
  sinComparacion: SinComparacion[];
  /** «businessId|fecha» de los días pausados con el local cerrado (los meses de la meta y los del año pasado). */
  cerrados: Set<string>;
  /** Todos los días pausados de los meses de la meta, con su motivo (la meta por día del panel de sede). */
  pausados: { businessId: number; fecha: string; motivo: string }[];
}> {
  const rango = [...mesesPasados, ...meses].sort();
  const [inicio, fin] = [`${rango[0]}-01`, `${rango.at(-1)}-01`];
  const [cierres, sinComparacion, pausados] = await Promise.all([
    (sql`
      SELECT business_id AS "businessId", desde::text AS desde, hasta::text AS hasta, motivo FROM cierres_sede
      WHERE business_id = ANY(${ids}) AND hasta >= ${inicio}::date AND desde < ${fin}::date + interval '1 month'
      ORDER BY desde
    ` as unknown as Promise<CierreSede[]>).catch(vacioSiNoHayTabla),
    (sql`
      SELECT business_id AS "businessId", mes_desde AS "mesDesde", mes_hasta AS "mesHasta", motivo FROM ventas_sin_comparacion
      WHERE business_id = ANY(${ids})
    ` as unknown as Promise<SinComparacion[]>).catch(vacioSiNoHayTabla),
    (sql`
      SELECT business_id AS "businessId", fecha::text AS fecha, motivo FROM dias_no_operativos
      WHERE business_id = ANY(${ids}) AND to_char(fecha, 'YYYY-MM') = ANY(${[...mesesPasados, ...meses]})
    ` as unknown as Promise<{ businessId: number; fecha: string; motivo: string }[]>).catch(vacioSiNoHayTabla),
  ]);
  return {
    cierres, sinComparacion, pausados,
    cerrados: new Set(pausados.filter((x) => esDiaCerrado(x.motivo)).map((x) => `${x.businessId}|${x.fecha}`)),
  };
}
