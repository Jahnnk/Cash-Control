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
import { hoyLima } from "@/lib/seis-cifras-sql";
import type { CompraInsumo, InsumosDeProducto } from "@/lib/productos/alerta-costo";
import type { AporteInsumo } from "@/lib/productos/desglose-insumos";
import type { FotoConArchivo } from "@/lib/productos/precios-vigentes";

const sql = neon(process.env.DATABASE_URL!);

export type DatosAlertaCosto = {
  hoy: string; fotos: FotoConArchivo[]; insumos: InsumosDeProducto[]; nombres: [string, string][];
  /** La última compra real (de Control de Caja) de cada insumo conectado, ya en la unidad del insumo. */
  compras: CompraInsumo[];
  /** Insumos conectados con un producto de las compras y la fecha de la última compra traída de Control de Caja. */
  conectados: number;
  ultimaCompra: string | null;
};

export async function getDatosAlertaCosto(): Promise<{ ok: true; datos: DatosAlertaCosto } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  try {
    const [fotos, carta, nombres, donde, ultima] = await Promise.all([
      sql`SELECT fecha::text AS fecha, origen, sku, nombre, unidad, precio::float AS precio, archivo FROM insumos_precios` as unknown as Promise<FotoConArchivo[]>,
      sql`SELECT ref, desglose FROM costos_carta WHERE desglose IS NOT NULL` as unknown as Promise<{ ref: string; desglose: AporteInsumo[] }[]>,
      leerNombresCorregidos(sql),
      leerDondeSeCompra(sql),
      (sql`SELECT to_char(max(fecha), 'YYYY-MM-DD') AS f FROM proveedor_precios WHERE caja_item_id IS NOT NULL` as unknown as Promise<{ f: string | null }[]>).catch(() => [{ f: null }]),
    ]);
    // De cada insumo, la compra real más reciente (las cotizaciones anotadas a mano no cuentan).
    const compras: CompraInsumo[] = [];
    for (const [k, lista] of donde.ofertas) {
      const ult = lista.filter((o) => !o.cotizado).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
      if (!ult) continue;
      const [origen, sku] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)];
      if (origen !== "Atelier" && origen !== "Cafetería") continue;
      compras.push({ origen, sku, precio: ult.precioInsumo, fecha: ult.fecha, proveedor: ult.proveedor });
    }
    const insumos: InsumosDeProducto[] = carta.map((c) => ({
      ref: c.ref,
      origen: c.ref.startsWith("AT-") ? "Atelier" : "Cafetería",
      aportes: (c.desglose ?? []).filter((a) => a.sku).map((a) => ({ sku: a.sku!, costo: Number(a.costo) || 0 })),
    }));
    return { ok: true, datos: { hoy: hoyLima(), fotos, insumos, nombres: [...nombres], compras, conectados: donde.conectados.size, ultimaCompra: ultima[0]?.f ?? null } };
  } catch (e) {
    console.error("[getDatosAlertaCosto] failed:", e);
    return { ok: false, error: "No se pudo leer el historial de precios de insumos." };
  }
}
