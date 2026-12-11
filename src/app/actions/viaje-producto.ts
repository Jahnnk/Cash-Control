"use server";

/**
 * El viaje del producto (Grupo → La carta, 10-dic-2026): lo de Atelier desde sus insumos hasta el precio que paga
 * el cliente en la cafetería. Solo lee. Motor: lib/productos/viaje-producto.ts.
 */

import { neon } from "@neondatabase/serverless";
import { getSessionRole, puedeLeerDireccion } from "@/lib/session-access";
import { leerCatalogo } from "@/lib/catalogo-costos-sql";
import { leerCartaConCostos, leerCatalogoCafeteria } from "@/lib/carta-sql";
import { viajesDesdeCatalogos, type ViajeProducto } from "@/lib/productos/viaje-producto";

const sql = neon(process.env.DATABASE_URL!);

export async function getViajesProducto(): Promise<{ ok: true; viajes: ViajeProducto[] } | { ok: false; error: string }> {
  if (!puedeLeerDireccion(await getSessionRole())) return { ok: false, error: "Solo dirección." };
  try {
    const [{ costos }, cafe, atelier] = await Promise.all([
      leerCartaConCostos(sql),
      leerCatalogoCafeteria(sql),
      leerCatalogo(sql, 1).then((c) => c.efectivo),
    ]);
    return { ok: true, viajes: viajesDesdeCatalogos(costos, cafe, atelier) };
  } catch (e) {
    console.error("[getViajesProducto]", e);
    return { ok: false, error: "No se pudo armar el viaje de los productos." };
  }
}
