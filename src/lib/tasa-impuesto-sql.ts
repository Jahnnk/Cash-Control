/** Lectura de la tasa de impuesto con fecha de vigencia (motor: lib/tasa-impuesto.ts). */
import type { NeonQueryFunction } from "@neondatabase/serverless";
import type { TasaImpuesto } from "./tasa-impuesto";

export async function leerTasas(sql: NeonQueryFunction<false, false>): Promise<TasaImpuesto[]> {
  return (await sql`SELECT desde::text AS desde, tasa::float AS tasa FROM tasas_impuesto ORDER BY desde`) as TasaImpuesto[];
}
