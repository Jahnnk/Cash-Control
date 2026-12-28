"use server";

/**
 * Cotizaciones que esperan el visto bueno de Jahnn (28-dic-2026): las de grupos y las B2B de Atelier. Alimenta el aviso
 * del Inicio y el número del menú. Solo quien decide las recibe; para los demás, null.
 */

import { neon } from "@neondatabase/serverless";
import { getSessionRole } from "@/lib/session-access";
import { accesoCotizador, sedePorId } from "@/lib/cotizador/reglas";
import { faltaMigracion } from "@/lib/cotizador/sql";

export type PorAprobar = { id: string; numero: string; cliente: string; sede: string; pide: string; atelier: boolean; precio: number | null; sugerido: number | null; total: number | null };

export async function getCotizacionesPorAprobar(): Promise<PorAprobar[] | null> {
  if (!accesoCotizador(await getSessionRole())?.decide) return null;
  const sql = neon(process.env.DATABASE_URL!); // aquí dentro: el menú importa este archivo y sus pruebas no tienen base
  try {
    const filas = (await sql`
      SELECT id::text, numero, cliente, business_id AS "businessId", actualizado_por AS pide, precio::float AS precio, sugerido::float AS sugerido, total::float AS total, actualizado_en AS en
      FROM cotizaciones WHERE estado = 'por_aprobar' AND interno->'_eliminada' IS NULL
      UNION ALL
      SELECT id::text, numero, cliente, 1, actualizado_por, NULL, NULL, total::float, actualizado_en
      FROM cotizaciones_b2b WHERE estado = 'por_aprobar' AND costos->'_eliminada' IS NULL
      ORDER BY en DESC LIMIT 50`) as { id: string; numero: string; cliente: string; businessId: number; pide: string; precio: number | null; sugerido: number | null; total: number | null }[];
    return filas.map((f) => ({
      id: f.id, numero: f.numero, cliente: f.cliente, sede: sedePorId(f.businessId)?.nombre ?? "Atelier", atelier: f.businessId === 1,
      pide: f.pide, precio: f.precio, sugerido: f.sugerido, total: f.total,
    }));
  } catch (e) {
    if (!faltaMigracion(e)) console.error("[getCotizacionesPorAprobar]", e);
    return null;
  }
}
