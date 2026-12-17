/**
 * Lecturas y escrituras de «Precios por revisar» (17-dic-2026). Sin tablas nuevas: las compras salen de Proveedores
 * (proveedor_precios + proveedor_producto_insumos, lo que trae Control de Caja) y lo «temporal» y el gasto guardado
 * viven en app_settings. Si algo falta, devuelve vacío.
 */

import type { NeonQueryFunction } from "@neondatabase/serverless";
import { leerArchivados, leerPreciosVigentes } from "./catalogo-costos-sql";
import { categoriaDelSku } from "./insumos-ficha";
import { claveInsumo, preciosPorRevisar, sumarDias, VENTANA_DIAS, type CompraReal, type PrecioPorRevisar, type Temporal } from "./precios-por-revisar";

type Sql = NeonQueryFunction<false, false>;

const CLAVE_TEMPORALES = "insumos_precio_temporal";
const CLAVE_GASTO = "insumos_gasto_mes";
/** El gasto guardado se renueva al abrir Insumos si tiene más de esto. */
const HORAS_GASTO = 20;

/** Las compras reales (no cotizadas) de la ventana más larga, ya en la unidad del insumo. */
export async function leerComprasReales(sql: Sql, hoy: string): Promise<CompraReal[]> {
  const desde = sumarDias(hoy, -Math.max(...Object.values(VENTANA_DIAS)));
  try {
    const filas = (await sql`
      SELECT to_char(pp.fecha, 'YYYY-MM-DD') AS fecha, pp.precio::float AS precio, pp.cantidad::float AS cantidad,
             e.origen, e.sku, e.factor::float AS factor, pv.nombre AS proveedor
      FROM proveedor_precios pp
      JOIN proveedor_producto_insumos e ON e.producto_id = pp.producto_id
      JOIN proveedores pv ON pv.id = pp.proveedor_id
      WHERE pp.caja_item_id IS NOT NULL AND pp.cantidad > 0 AND pp.fecha >= ${desde}::date`) as
      { fecha: string; precio: number; cantidad: number; origen: string; sku: string; factor: number; proveedor: string }[];
    return filas.map((f) => ({ origen: f.origen, sku: f.sku, fecha: f.fecha, precio: (f.precio / f.cantidad) * f.factor, proveedor: f.proveedor }));
  } catch {
    return [];
  }
}

export async function leerTemporales(sql: Sql): Promise<Record<string, Temporal>> {
  try {
    const r = (await sql`SELECT value FROM app_settings WHERE key = ${CLAVE_TEMPORALES}`) as { value: Record<string, Temporal> }[];
    return r[0]?.value ?? {};
  } catch {
    return {};
  }
}

/** Marca (o quita, con `t` null) un insumo como temporal. Limpia de paso los que ya vencieron. */
export async function guardarTemporal(sql: Sql, origen: string, sku: string, t: Temporal | null, hoy: string, quien: string): Promise<void> {
  const actuales = await leerTemporales(sql);
  const n: Record<string, Temporal> = {};
  for (const [k, v] of Object.entries(actuales)) if (v.hasta >= hoy) n[k] = v;
  const k = claveInsumo(origen, sku);
  if (t) n[k] = t; else delete n[k];
  await sql`INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (${CLAVE_TEMPORALES}, ${JSON.stringify(n)}::jsonb, now(), ${quien})
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`;
}

type GastoGuardado = { el: string; gasto: Record<string, number> };

/** El gasto al mes por insumo que calculó Insumos la última vez (para el aviso del Inicio, que no lo recalcula). */
export async function leerGastoGuardado(sql: Sql): Promise<GastoGuardado | null> {
  try {
    const r = (await sql`SELECT value FROM app_settings WHERE key = ${CLAVE_GASTO}`) as { value: GastoGuardado }[];
    return r[0]?.value ?? null;
  } catch {
    return null;
  }
}

/** Guarda el gasto si el guardado es viejo (no escribe en cada visita). */
export async function guardarGastoSiHaceFalta(sql: Sql, gasto: Map<string, number>): Promise<void> {
  try {
    const ya = await leerGastoGuardado(sql);
    if (ya && Date.now() - Date.parse(ya.el) < HORAS_GASTO * 3_600_000) return;
    const valor: GastoGuardado = { el: new Date().toISOString(), gasto: Object.fromEntries([...gasto].filter(([, g]) => g > 0).map(([k, g]) => [k, Math.round(g * 100) / 100])) };
    await sql`INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (${CLAVE_GASTO}, ${JSON.stringify(valor)}::jsonb, now(), 'Insumos')
              ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`;
  } catch {
    /* sin app_settings: el aviso del Inicio solo no se muestra */
  }
}

/**
 * La lista de precios por revisar sin recalcular las ventas: usa el gasto que guardó Insumos. La leen el aviso del
 * Inicio y la alerta del Cuadro de precios, así los tres dicen lo mismo. Sin gasto guardado o sin compras, vacía.
 */
export async function revisionLiviana(sql: Sql, hoy: string): Promise<PrecioPorRevisar[]> {
  const [gasto, compras] = await Promise.all([leerGastoGuardado(sql), leerComprasReales(sql, hoy)]);
  if (!gasto || compras.length === 0) return [];
  const [{ vigentes }, temporales, fichas, archivados] = await Promise.all([
    leerPreciosVigentes(sql),
    leerTemporales(sql),
    (sql`SELECT origen, sku, categoria FROM insumos_ficha WHERE categoria IS NOT NULL` as unknown as Promise<{ origen: string; sku: string; categoria: string }[]>).catch(() => []),
    leerArchivados(sql),
  ]);
  const cat = new Map(fichas.map((f) => [claveInsumo(f.origen, f.sku), f.categoria]));
  return preciosPorRevisar(
    vigentes.filter((v) => !archivados.has(claveInsumo(v.origen, v.sku))).map((v) => {
      const k = claveInsumo(v.origen, v.sku);
      return { origen: v.origen, sku: v.sku, nombre: v.nombre, unidad: v.unidad, categoria: cat.get(k) ?? categoriaDelSku(v.sku), precio: v.precio, gastoMes: gasto.gasto[k] ?? 0 };
    }),
    compras, hoy, temporales,
  ).lista;
}
