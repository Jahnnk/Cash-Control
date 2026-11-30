"use server";

/**
 * Detalle de mermas por producto · Actions.
 *
 * El admin ya registraba el importe total de mermas del día; ahora puede
 * detallar QUÉ se mermó (producto, cantidad, costo unitario, motivo y
 * acción tomada) para categorizar qué insumos sufren más merma — el
 * formato replica el cuadro de Notion de Jahnn (Insumos & Packaging).
 *
 * Regla de coherencia: al guardar el detalle de un día, el campo
 * mermas_soles de upselling_daily se actualiza con la SUMA del detalle
 * (una sola fuente de verdad para los KPIs). El importe manual sin
 * detalle sigue siendo válido (compatibilidad).
 *
 * Resiliente pre-migración: sin la tabla merma_items, lecturas vacías y
 * escrituras con aviso claro.
 */

import { neon } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import { activeBusinessId } from "@/lib/active-business";
import { getSessionRole } from "@/lib/session-access";
import { costoPorUnidadRegistrada, type UnidadBase } from "@/lib/costos-preparaciones";
import { catalogoParaMermas } from "@/lib/mermas-catalogo-sql";
import { listaParaMermas } from "@/lib/productos/lista-mermas";

const sql = neon(process.env.DATABASE_URL!);

async function hasAccess(bId: number): Promise<boolean> {
  const role = await getSessionRole();
  if (role?.kind === "full") return true;
  return role?.kind === "admin" && role.sede === bId;
}

export type MermaItem = {
  producto: string;
  cantidad: number;
  unidad: string | null;      // kg, und, lt… (texto libre)
  costoUnit: number;          // S/ por unidad (4 decimales)
  total: number;              // cantidad × costo (redondeado a 2)
  motivo: string | null;      // Merma de calidad, Vencimiento, …
  accion: string | null;      // Descarte, Reproceso, …
  /**
   * Ítem de la lista de costos del sistema (ver
   * actions/costos-preparaciones.ts). Si viene, el costo lo pone el
   * servidor desde la lista — la administradora no lo puede cambiar.
   */
  costoRef?: string | null;
};

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Detalle de mermas de un día. */
export async function getMermaItems(date: string): Promise<
  | { ok: true; items: MermaItem[]; tableReady: boolean }
  | { ok: false; error: string }
> {
  const bId = await activeBusinessId();
  if (!(await hasAccess(bId))) return { ok: false, error: "Sin acceso." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Fecha inválida." };
  try {
    const rows = (await sql`
      SELECT producto, cantidad::float AS cantidad, unidad,
             costo_unit::float AS "costoUnit", total::float AS total, motivo, accion,
             costo_ref AS "costoRef"
      FROM merma_items
      WHERE business_id = ${bId} AND date = ${date}
      ORDER BY id
    `) as MermaItem[];
    return { ok: true, items: rows, tableReady: true };
  } catch {
    return { ok: true, items: [], tableReady: false };
  }
}

/**
 * Guarda el detalle de mermas del día (reemplazo idempotente: DELETE +
 * INSERT del día) y sincroniza mermas_soles con la suma.
 */
export async function saveMermaDetail(input: {
  date: string;
  items: MermaItem[];
}): Promise<{ ok: true; total: number } | { ok: false; error: string }> {
  const bId = await activeBusinessId();
  if (!(await hasAccess(bId))) return { ok: false, error: "Sin acceso." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "Fecha inválida." };
  for (const it of input.items) {
    if (!it.producto?.trim()) return { ok: false, error: "Cada merma necesita el producto o insumo." };
    if (!Number.isFinite(it.cantidad) || it.cantidad <= 0) return { ok: false, error: `Cantidad inválida en "${it.producto}".` };
    if (!Number.isFinite(it.costoUnit) || it.costoUnit < 0) return { ok: false, error: `Costo inválido en "${it.producto}".` };
  }
  // El costo de lo que viene de la lista lo pone el servidor.
  const refs = [...new Set(input.items.map((it) => it.costoRef).filter((r): r is string => !!r))];
  const lista = new Map<string, { unidad: UnidadBase; costo: number }>();
  if (refs.length > 0) {
    // La misma lista que vio el administrador (insumos + recetas del sistema, de Atelier o de cafeterías).
    for (const i of await catalogoParaMermas(sql, bId)) if (refs.includes(i.ref)) lista.set(i.ref, i);
  }
  const clean = [];
  for (const it of input.items) {
    let costoUnit = it.costoUnit;
    let costoRef: string | null = null;
    if (it.costoRef) {
      const item = lista.get(it.costoRef);
      if (!item) return { ok: false, error: `"${it.producto}" ya no está en la lista de costos. Vuelve a elegirlo.` };
      const c = costoPorUnidadRegistrada(item, it.unidad?.trim() ?? "");
      if (c === null) return { ok: false, error: `La unidad de "${it.producto}" no calza con su costo (${item.unidad}).` };
      costoUnit = c;
      costoRef = it.costoRef;
    }
    clean.push({
      producto: it.producto.trim(),
      cantidad: it.cantidad,
      unidad: it.unidad?.trim() || null,
      costoUnit: r4(costoUnit),
      total: r2(it.cantidad * costoUnit),
      motivo: it.motivo?.trim() || null,
      accion: it.accion?.trim() || null,
      costoRef,
    });
  }
  const total = r2(clean.reduce((s, it) => s + it.total, 0));
  try {
    await sql.transaction([
      sql`DELETE FROM merma_items WHERE business_id = ${bId} AND date = ${input.date}`,
      ...clean.map((it) => sql`
        INSERT INTO merma_items (business_id, date, producto, cantidad, unidad, costo_unit, total, motivo, accion, costo_ref)
        VALUES (${bId}, ${input.date}, ${it.producto}, ${it.cantidad}, ${it.unidad}, ${it.costoUnit}, ${it.total}, ${it.motivo}, ${it.accion}, ${it.costoRef})`),
      // Una sola fuente de verdad: el KPI del día = suma del detalle.
      sql`INSERT INTO upselling_daily (business_id, date, mermas_soles, source, updated_at)
          VALUES (${bId}, ${input.date}, ${total}, 'manual', NOW())
          ON CONFLICT (business_id, date) DO UPDATE
            SET mermas_soles = EXCLUDED.mermas_soles, updated_at = NOW()`,
    ]);
    revalidatePath("/[negocio]/panel", "page");
    return { ok: true, total };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/merma_items/.test(msg)) {
      return { ok: false, error: "Falta la migración de mermas (tabla merma_items) — avísale a Jahnn. Mientras tanto puedes registrar el importe total." };
    }
    console.error("[saveMermaDetail] failed:", err);
    return { ok: false, error: msg || "Error al guardar el detalle de mermas" };
  }
}

export type MermaMonthSummary = {
  totalMes: number;
  /** Top productos mermados del mes (para categorizar qué sufre más). */
  top: { producto: string; total: number; veces: number; cantidad: number; unidad: string | null }[];
};

/** Resumen del mes: qué productos están sufriendo más merma. */
export async function getMermasMonthSummary(month: string): Promise<
  | { ok: true; data: MermaMonthSummary; tableReady: boolean }
  | { ok: false; error: string }
> {
  const bId = await activeBusinessId();
  if (!(await hasAccess(bId))) return { ok: false, error: "Sin acceso." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { ok: false, error: "Mes inválido." };
  try {
    const rows = (await sql`
      SELECT producto, SUM(total)::float AS total, COUNT(*)::int AS veces,
             SUM(cantidad)::float AS cantidad, MAX(unidad) AS unidad
      FROM merma_items
      WHERE business_id = ${bId} AND date >= ${month + "-01"}
        AND date < (${month + "-01"}::date + INTERVAL '1 month')
      GROUP BY producto
      ORDER BY SUM(total) DESC
    `) as { producto: string; total: number; veces: number; cantidad: number; unidad: string | null }[];
    // El total del mes se calcula sobre TODOS los productos; el top solo muestra 10.
    const totalMes = r2(rows.reduce((s, r) => s + r.total, 0));
    return { ok: true, data: { totalMes, top: rows.slice(0, 10).map((r) => ({ ...r, total: r2(r.total) })) }, tableReady: true };
  } catch {
    return { ok: true, data: { totalMes: 0, top: [] }, tableReady: false };
  }
}

/**
 * La lista de productos para anotar una merma en una cafetería (14-nov-2026): lo que la sede vendió en los últimos
 * meses (nombres de Byte) más lo que Atelier le manda a las cafeterías. Con el nombre de la lista, la merma se cruza
 * sola con el producto (lib/productos/cruce-atelier.ts). Solo nombres: el costo lo sigue poniendo quien registra.
 * Atelier no la usa: tiene su lista de costos (getCatalogoCostos).
 */
export async function getProductosParaMerma(): Promise<string[]> {
  const bId = await activeBusinessId();
  if (bId === 1 || !(await hasAccess(bId))) return [];
  try {
    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
    let a = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7));
    const meses: string[] = [];
    for (let i = 0; i < 4; i++) { meses.push(`${a}-${String(m).padStart(2, "0")}`); m -= 1; if (m === 0) { m = 12; a -= 1; } }
    const nombres = async (sede: number) => ((await sql`
      SELECT DISTINCT r.product_name_raw AS nombre
      FROM unnest(${meses}::text[]) AS mes CROSS JOIN LATERAL rotacion_efectiva(${sede}, mes) r
    `) as { nombre: string }[]).map((r) => r.nombre);
    const [sede, atelier] = await Promise.all([nombres(bId), nombres(1)]);
    return listaParaMermas(sede, atelier);
  } catch (e) {
    console.error("[getProductosParaMerma] failed:", e);
    return [];
  }
}
