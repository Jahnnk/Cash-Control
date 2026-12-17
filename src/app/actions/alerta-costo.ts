"use server";

/**
 * Alerta por costo (Cuadro de precios, 17-dic-2026) · lectura liviana. Trae el historial de precios de los insumos
 * (insumos_precios) y qué insumos lleva cada producto de la carta (costos_carta.desglose). El cruce con la carta y
 * las ventas se hace en el navegador (lib/productos/alerta-costo.ts), con la carta que el cuadro ya tiene.
 */

import { neon } from "@neondatabase/serverless";
import { requireLectura } from "@/lib/session-access";
import { leerNombresCorregidos } from "@/lib/catalogo-costos-sql";
import { hoyLima } from "@/lib/seis-cifras-sql";
import type { InsumosDeProducto } from "@/lib/productos/alerta-costo";
import type { AporteInsumo } from "@/lib/productos/desglose-insumos";
import type { FotoConArchivo } from "@/lib/productos/precios-vigentes";

const sql = neon(process.env.DATABASE_URL!);

export type DatosAlertaCosto = { hoy: string; fotos: FotoConArchivo[]; insumos: InsumosDeProducto[]; nombres: [string, string][] };

export async function getDatosAlertaCosto(): Promise<{ ok: true; datos: DatosAlertaCosto } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  try {
    const [fotos, carta, nombres] = await Promise.all([
      sql`SELECT fecha::text AS fecha, origen, sku, nombre, unidad, precio::float AS precio, archivo FROM insumos_precios` as unknown as Promise<FotoConArchivo[]>,
      sql`SELECT ref, desglose FROM costos_carta WHERE desglose IS NOT NULL` as unknown as Promise<{ ref: string; desglose: AporteInsumo[] }[]>,
      leerNombresCorregidos(sql),
    ]);
    const insumos: InsumosDeProducto[] = carta.map((c) => ({
      ref: c.ref,
      origen: c.ref.startsWith("AT-") ? "Atelier" : "Cafetería",
      aportes: (c.desglose ?? []).filter((a) => a.sku).map((a) => ({ sku: a.sku!, costo: Number(a.costo) || 0 })),
    }));
    return { ok: true, datos: { hoy: hoyLima(), fotos, insumos, nombres: [...nombres] } };
  } catch (e) {
    console.error("[getDatosAlertaCosto] failed:", e);
    return { ok: false, error: "No se pudo leer el historial de precios de insumos." };
  }
}
