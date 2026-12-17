"use server";

/**
 * Alerta por costo (Cuadro de precios, 17-dic-2026) · lectura liviana. Trae el historial de precios de los insumos
 * (insumos_precios) y qué insumos lleva cada producto de la carta (costos_carta.desglose). El cruce con la carta y
 * las ventas se hace en el navegador (lib/productos/alerta-costo.ts), con la carta que el cuadro ya tiene.
 */

import { neon } from "@neondatabase/serverless";
import { requireLectura } from "@/lib/session-access";
import { leerNombresCorregidos } from "@/lib/catalogo-costos-sql";
import { leerDondeSeCompra } from "@/lib/proveedores-sql";
import { revisionLiviana } from "@/lib/precios-por-revisar-sql";
import { hoyLima } from "@/lib/seis-cifras-sql";
import type { CompraInsumo, InsumosDeProducto } from "@/lib/productos/alerta-costo";
import type { AporteInsumo } from "@/lib/productos/desglose-insumos";
import type { FotoConArchivo } from "@/lib/productos/precios-vigentes";

const sql = neon(process.env.DATABASE_URL!);

export type DatosAlertaCosto = {
  hoy: string; fotos: FotoConArchivo[]; insumos: InsumosDeProducto[]; nombres: [string, string][];
  /** Lo que se paga hoy por cada insumo que está «por revisar» (el precio típico de sus compras de Control de Caja, el
   * mismo motor que Insumos y el Inicio), ya en la unidad del insumo. Solo los que se compran más caro. */
  compras: CompraInsumo[];
  /** Insumos conectados con un producto de las compras y la fecha de la última compra traída de Control de Caja. */
  conectados: number;
  ultimaCompra: string | null;
};

export async function getDatosAlertaCosto(): Promise<{ ok: true; datos: DatosAlertaCosto } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  try {
    const hoy = hoyLima();
    const [fotos, carta, nombres, donde, ultima, revision] = await Promise.all([
      sql`SELECT fecha::text AS fecha, origen, sku, nombre, unidad, precio::float AS precio, archivo FROM insumos_precios` as unknown as Promise<FotoConArchivo[]>,
      sql`SELECT ref, desglose FROM costos_carta WHERE desglose IS NOT NULL` as unknown as Promise<{ ref: string; desglose: AporteInsumo[] }[]>,
      leerNombresCorregidos(sql),
      leerDondeSeCompra(sql),
      (sql`SELECT to_char(max(fecha), 'YYYY-MM-DD') AS f FROM proveedor_precios WHERE caja_item_id IS NOT NULL` as unknown as Promise<{ f: string | null }[]>).catch(() => [{ f: null }]),
      revisionLiviana(sql, hoy),
    ]);
    // Precios por revisar (17-dic-2026): un pico de una semana ya no avisa; cuenta el precio típico que se queda.
    const compras: CompraInsumo[] = revision
      .filter((x) => x.diferenciaPct > 0 && x.compras.length > 0 && (x.origen === "Atelier" || x.origen === "Cafetería"))
      .map((x) => ({ origen: x.origen as CompraInsumo["origen"], sku: x.sku, precio: x.tipico, fecha: x.compras[0].fecha, proveedor: x.compras[0].proveedor }));
    const insumos: InsumosDeProducto[] = carta.map((c) => ({
      ref: c.ref,
      origen: c.ref.startsWith("AT-") ? "Atelier" : "Cafetería",
      aportes: (c.desglose ?? []).filter((a) => a.sku).map((a) => ({ sku: a.sku!, costo: Number(a.costo) || 0 })),
    }));
    return { ok: true, datos: { hoy, fotos, insumos, nombres: [...nombres], compras, conectados: donde.conectados.size, ultimaCompra: ultima[0]?.f ?? null } };
  } catch (e) {
    console.error("[getDatosAlertaCosto] failed:", e);
    return { ok: false, error: "No se pudo leer el historial de precios de insumos." };
  }
}
