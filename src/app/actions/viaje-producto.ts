"use server";

/**
 * El viaje del producto (Grupo → La carta, 10-dic-2026): lo de Atelier desde sus insumos hasta el precio que paga
 * el cliente en la cafetería. Solo lee. Motor: lib/productos/viaje-producto.ts.
 */

import { neon } from "@neondatabase/serverless";
import { getSessionRole, puedeLeerDireccion } from "@/lib/session-access";
import { leerCatalogo } from "@/lib/catalogo-costos-sql";
import { leerCartaConCostos, leerCatalogoCafeteria } from "@/lib/carta-sql";
import { armarViajes, type ViajeProducto } from "@/lib/productos/viaje-producto";

const sql = neon(process.env.DATABASE_URL!);

export async function getViajesProducto(): Promise<{ ok: true; viajes: ViajeProducto[] } | { ok: false; error: string }> {
  if (!puedeLeerDireccion(await getSessionRole())) return { ok: false, error: "Solo dirección." };
  try {
    const [{ costos }, cafe, atelier] = await Promise.all([
      leerCartaConCostos(sql),
      leerCatalogoCafeteria(sql),
      leerCatalogo(sql, 1).then((c) => c.efectivo),
    ]);
    // Lo que le cuesta a Atelier: el de la carta (también los productos creados en el sistema, AT-S00x) o su receta.
    const insCarta = new Map(costos.filter((c) => c.ref.startsWith("AT-") && (c.costoInsumos ?? 0) > 0).map((c) => [c.ref, c.costoInsumos!]));
    const insReceta = new Map<string, number>();
    const nombres = new Map<string, string>();
    for (const i of atelier) {
      if (i.tipo === "insumo") continue;
      const ref = i.reemplaza ?? i.ref;
      if (i.costo > 0) insReceta.set(ref, i.costo);
      nombres.set(ref, i.nombre);
    }
    const viajes = armarViajes({
      carta: costos, recetas: cafe.recetas, cafeteria: cafe.efectivo,
      insumosAtelier: (ref) => insCarta.get(ref) ?? insReceta.get(ref) ?? null,
      nombreAtelier: (ref) => nombres.get(ref) ?? null,
    });
    return { ok: true, viajes };
  } catch (e) {
    console.error("[getViajesProducto]", e);
    return { ok: false, error: "No se pudo armar el viaje de los productos." };
  }
}
