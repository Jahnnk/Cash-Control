/**
 * La carta de las cafeterías tal como la ve todo el sistema: el último Excel de pricing (costos_carta) con
 * los cambios hechos en el sistema encima (carta_sistema, lib/productos/carta-sistema.ts). Única puerta de
 * lectura de la carta: Productos, Candidatos, Precios y Recetas y costos leen de aquí.
 * Resiliente pre-migración: sin columnas nuevas o sin la tabla carta_sistema, devuelve lo que haya.
 */

import type { NeonQueryFunction } from "@neondatabase/serverless";
import type { CostoCarta } from "@/lib/productos/costos-carta";
import { aplicarCartaSistema, aplicarDondeSeVende, type CambioCarta } from "@/lib/productos/carta-sistema";
import { ajustarDesglose } from "@/lib/productos/precios-vigentes";
import { claveInsumo, leerArchivados, leerCatalogo, leerPreciosVigentes } from "@/lib/catalogo-costos-sql";
import { desglosador } from "@/lib/productos/desglose-recetas";
import { costoTienda } from "@/lib/productos/receta-carta";
import { catalogoEfectivo, type RecetaSistema } from "@/lib/recetas";
import { CAFETERIAS, catalogoBaseCafeteria, parteDeAtelier, recetasAtelierParaCafeterias, type ProductoAtelier } from "@/lib/recetas-cafeteria";
import { METAS, precioPorMargen } from "@/lib/precios-sugeridos";
import type { CostoPreparacion, DetalleReceta } from "@/lib/costos-preparaciones";
import type { PrecioVigente } from "@/lib/productos/precios-vigentes";

type Sql = NeonQueryFunction<false, false>;

export async function leerCambiosCarta(sql: Sql): Promise<CambioCarta[]> {
  try {
    return (await sql`
      SELECT ref, nombre, nombre_carta AS "nombreCarta", seccion, origen, categoria, precio::float AS precio, costo::float AS costo, nuevo, receta,
             to_char(actualizado_el AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS "actualizadoEl"
      FROM carta_sistema`) as CambioCarta[];
  } catch {
    return [];
  }
}

async function leerRecetasCafeteria(sql: Sql): Promise<RecetaSistema[]> {
  try {
    const rows = (await sql`
      SELECT id, nombre, tipo, categoria, detalle, reemplaza_ref FROM recetas_sistema WHERE business_id = ${CAFETERIAS} ORDER BY nombre
    `) as { id: number; nombre: string; tipo: RecetaSistema["tipo"]; categoria: string | null; detalle: DetalleReceta; reemplaza_ref: string | null }[];
    return rows.map((r) => ({ id: r.id, nombre: r.nombre, tipo: r.tipo, categoria: r.categoria, detalle: r.detalle, reemplaza: r.reemplaza_ref }));
  } catch {
    return [];
  }
}

/** Las recetas de Atelier que no están en la carta, para la lista de las cafeterías (28-nov-2026). */
function masAtelierDe(carta: CostoCarta[], atelier: CostoPreparacion[], internos: { ref: string; precio: number }[], arch: { ref: string }[], cambios: CambioCarta[] = []): ProductoAtelier[] {
  const yaEstan = new Set(carta.filter((c) => c.ref.startsWith("AT-") && c.costo > 0).map((c) => c.ref));
  // La receta enlazada a un producto nuevo de la carta (Croissant Clásico AT-S006 → REC:193) ya está con el
  // precio interno de la carta: sin esto salía dos veces, una con «precio interno sugerido» (10-dic-2026).
  for (const c of cambios) if (c.receta?.tipo === "atelier" && c.receta.recetaRef && yaEstan.has(c.ref)) yaEstan.add(c.receta.recetaRef);
  return recetasAtelierParaCafeterias(atelier, yaEstan, new Map(internos.map((x) => [x.ref, x.precio])),
    new Set(arch.map((a) => a.ref)), (costo) => precioPorMargen(costo, METAS.margenInterno));
}
const leerInternos = (sql: Sql) => (sql`SELECT ref, precio::float AS precio FROM precios_internos` as unknown as Promise<{ ref: string; precio: number }[]>).catch(() => []);
const leerArchAtelier = (sql: Sql) => (sql`SELECT ref FROM recetas_archivadas WHERE business_id = 1` as unknown as Promise<{ ref: string }[]>).catch(() => []);

/** La lista de costos de las cafeterías: sus insumos, lo de Atelier a precio interno y sus recetas (lib/recetas-cafeteria.ts). */
function catalogoCafeteria(carta: CostoCarta[], vigentes: PrecioVigente[], recetas: RecetaSistema[], masAtelier: ProductoAtelier[] = [], atelier: CostoPreparacion[] = []) {
  // La unidad de lo de Atelier sale de su receta: «Crema Pastelera (kg)» se vende por kilo, no por unidad (28-nov-2026).
  const unidadAt = new Map(atelier.map((i) => [i.reemplaza ?? i.ref, i.unidad]));
  // El nombre también sale de la receta de Atelier: si Jahnn la renombra, las cafeterías ven el nombre nuevo
  // (29-nov-2026). Sin receta, queda el nombre de la carta.
  const nombreAt = new Map(atelier.map((i) => [i.reemplaza ?? i.ref, i.nombre]));
  const deCarta = carta.filter((c) => c.ref.startsWith("AT-") && c.costo > 0).map((c) => {
    const u = unidadAt.get(c.ref);
    return { ref: c.ref, nombre: nombreAt.get(c.ref) || c.nombre, interno: c.costo, unidad: u === "kg" || u === "l" ? u : "und" as const };
  });
  const base = catalogoBaseCafeteria(vigentes.filter((v) => v.origen === "Cafetería"), [...deCarta, ...masAtelier]);
  return { base, efectivo: catalogoEfectivo(base, recetas) };
}

export type CatalogoCafeteria = {
  base: CostoPreparacion[];
  recetas: RecetaSistema[];
  efectivo: CostoPreparacion[];
  /** SKUs de insumos de cafetería archivados (siguen costeando, no se ofrecen). */
  archivados: string[];
  /** Productos de la carta que se preparan en la cafetería, con el costo del Excel (para comparar). */
  carta: { ref: string; nombre: string; seccion: string | null; costoExcel: number | null; precio: number | null }[];
};

export async function leerCatalogoCafeteria(sql: Sql): Promise<CatalogoCafeteria> {
  const [carta, { vigentes }, recetas, archivados, excel, atelier, internos, archAtelier] = await Promise.all([
    leerCarta(sql), leerPreciosVigentes(sql), leerRecetasCafeteria(sql), leerArchivados(sql),
    (sql`SELECT ref, costo::float AS costo FROM costos_carta` as unknown as Promise<{ ref: string; costo: number }[]>).catch(() => []),
    leerCatalogo(sql, 1).then((c) => c.efectivo).catch(() => [] as CostoPreparacion[]),
    leerInternos(sql), leerArchAtelier(sql),
  ]);
  const masAtelier = masAtelierDe(carta, atelier, internos, archAtelier, await leerCambiosCarta(sql));
  const { base, efectivo } = catalogoCafeteria(carta, vigentes, recetas, masAtelier, atelier);
  const costoExcel = new Map(excel.map((e) => [e.ref, e.costo]));
  return {
    base, recetas, efectivo,
    archivados: base.filter((i) => i.tipo === "insumo" && archivados.has(claveInsumo("Cafetería", i.ref))).map((i) => i.ref),
    carta: carta.filter((c) => !c.ref.startsWith("AT-")).map((c) => ({ ref: c.ref, nombre: c.nombre, seccion: c.seccion ?? null, costoExcel: costoExcel.get(c.ref) ?? null, precio: c.precio && c.precio > 0 ? c.precio : null })),
  };
}

export async function leerCarta(sql: Sql): Promise<CostoCarta[]> {
  const [excel, cambios] = await Promise.all([
    (sql`SELECT ref, nombre, nombre_carta AS "nombreCarta", categoria, costo::float AS costo, precio::float AS precio, origen, insumos, seccion, en_carta AS "enCarta", desglose FROM costos_carta` as unknown as Promise<CostoCarta[]>)
      // Antes de la migración del desglose por insumo (18-nov-2026): sin esa columna.
      .catch(() => (sql`SELECT ref, nombre, nombre_carta AS "nombreCarta", categoria, costo::float AS costo, precio::float AS precio, origen, insumos, seccion, en_carta AS "enCarta" FROM costos_carta` as unknown as Promise<CostoCarta[]>))
      // Antes de la migración de sección y en-carta (7-nov-2026): sin esas dos columnas.
      .catch(() => (sql`SELECT ref, nombre, nombre_carta AS "nombreCarta", categoria, costo::float AS costo, precio::float AS precio, origen, insumos FROM costos_carta` as unknown as Promise<CostoCarta[]>))
      // Antes de la migración de origen e insumos (8-oct-2026): sin esas dos columnas.
      .catch(() => (sql`SELECT ref, nombre, nombre_carta AS "nombreCarta", categoria, costo::float AS costo, precio::float AS precio FROM costos_carta` as unknown as Promise<CostoCarta[]>))
      .catch(() => [] as CostoCarta[]),
    leerCambiosCarta(sql),
  ]);
  return aplicarDondeSeVende(aplicarCartaSistema(excel, cambios), await leerDondeSeVende(sql));
}

/** «Dónde se vende» (10-dic-2026). Antes de la migración: sin la tabla, nada. */
export async function leerDondeSeVende(sql: Sql): Promise<{ ref: string; soloMostrador: boolean; temporada: number[] | null }[]> {
  type Fila = { ref: string; soloMostrador: boolean; temporada: number[] | null };
  try {
    return (await sql`SELECT ref, solo_mostrador AS "soloMostrador", temporada FROM donde_se_vende`) as Fila[];
  } catch {
    // Antes de la columna de temporada (11-dic-2026).
    return ((await sql`SELECT ref, solo_mostrador AS "soloMostrador" FROM donde_se_vende`.catch(() => [])) as Fila[]).map((f) => ({ ...f, temporada: null }));
  }
}

/**
 * La carta con su costo de INSUMOS y los vínculos Byte → carta. Food cost real: lo de Atelier (AT-) al costo
 * de Atelier; lo que se prepara en la cafetería (CF-, MN-), a su costo. Con los precios de insumos cambiados
 * en el sistema (fase 1, 18-nov-2026): lo que prepara la cafetería sube con sus precios; lo de Atelier ya sube
 * por la lista de Atelier (leerCatalogo) y aquí solo se ajusta su desglose, para que el simulador parta de hoy.
 */
/** Parte del costo que viene de productos de Atelier en el desglose (torta entera que la cafetería porciona). */
function parteAtelierDe(desglose: { sku: string | null; costo: number }[] | null | undefined): number {
  const total = (desglose ?? []).reduce((t, x) => t + x.costo, 0);
  if (!desglose || total <= 0) return 0;
  return desglose.filter((x) => x.sku && /^AT[-R]/i.test(x.sku)).reduce((t, x) => t + x.costo, 0) / total;
}

export async function leerCartaConCostos(sql: Sql): Promise<{ costos: CostoCarta[]; vinculos: Map<string, string> }> {
  const [costos, vinculos, catalogoAtelier, { vigentes, factores }, cambios, recetasCafeteria] = await Promise.all([
    leerCarta(sql),
    (sql`SELECT clave, ref FROM carta_vinculos` as unknown as Promise<{ clave: string; ref: string }[]>).catch(() => []),
    leerCatalogo(sql, 1).then((c) => c.efectivo).catch(() => []),
    leerPreciosVigentes(sql),
    leerCambiosCarta(sql),
    leerRecetasCafeteria(sql),
  ]);
  const [internosAt, archAt] = recetasCafeteria.length > 0 ? await Promise.all([leerInternos(sql), leerArchAtelier(sql)]) : [[], []];
  const recetas = new Map(cambios.filter((c) => c.nuevo && c.receta).map((c) => [c.ref, c.receta!]));
  for (const c of costos) {
    if (!c.desglose || c.desglose.length === 0 || recetas.has(c.ref)) continue;
    const deAtelier = c.ref.startsWith("AT-");
    const { desglose, delta } = ajustarDesglose(c.desglose, deAtelier ? "Atelier" : "Cafetería", factores);
    c.desglose = desglose;
    if (!deAtelier && delta !== 0) c.costo = Math.max(0, c.costo + delta);
  }
  // Productos nuevos que se preparan en tienda (fase 2b): su costo sale de su receta con los precios de HOY
  // (insumos de la cafetería y lo de Atelier a su precio interno), así que no se ajusta arriba.
  const cafeteria = new Map(vigentes.filter((v) => v.origen === "Cafetería").map((v) => [v.sku, v]));
  const internos = new Map(costos.filter((c) => c.ref.startsWith("AT-")).map((c) => [c.ref, c.costo]));
  for (const c of costos) {
    const r = recetas.get(c.ref);
    if (r?.tipo !== "tienda") continue;
    const t = costoTienda(r, (sku) => cafeteria.get(sku) ?? null, (ref) => internos.get(ref) ?? null);
    c.costo = t.costo ?? 0;
    c.desglose = t.costo !== null ? t.desglose : null;
  }
  // Recetas de las cafeterías (26-nov-2026): el producto de la carta que tiene receta cuesta lo que dice su
  // receta, con los precios de hoy, y su desglose por insumo sale de ella (23-dic-2026; antes, el del Excel a escala).
  if (recetasCafeteria.length > 0) {
    const { efectivo } = catalogoCafeteria(costos, vigentes, recetasCafeteria, masAtelierDe(costos, catalogoAtelier, internosAt, archAt, cambios), catalogoAtelier);
    const desglosar = desglosador(efectivo);
    const porRef = new Map(efectivo.flatMap((i) => (i.reemplaza ? [[i.ref, i], [i.reemplaza, i]] : [[i.ref, i]]) as [string, CostoPreparacion][]));
    const porCarta = new Map(efectivo.filter((i) => i.origen === "sistema" && i.reemplaza).map((i) => [i.reemplaza!, i.costo]));
    for (const c of costos) {
      const nuevo = porCarta.get(c.ref);
      // La receta de Recetas Cafeterías manda también sobre la «receta de tienda» vieja del asistente (28-nov-2026).
      if (nuevo === undefined || c.ref.startsWith("AT-") || recetas.get(c.ref)?.tipo === "atelier") continue;
      c.parteAtelier = parteDeAtelier(porRef.get(c.ref)!.detalle!, (ref) => porRef.get(ref));
      const deReceta = desglosar(c.ref);
      if (deReceta) c.desglose = deReceta;
      else if (c.desglose && c.costo > 0) c.desglose = c.desglose.map((x) => ({ ...x, costo: Math.round((x.costo * nuevo) / c.costo * 10000) / 10000 }));
      c.costo = nuevo;
    }
  }
  // Lo de Atelier: su desglose también sale de su receta de hoy, al costo de Atelier.
  const desglosarAtelier = desglosador(catalogoAtelier);
  for (const c of costos) {
    if (!c.ref.startsWith("AT-")) continue;
    const r = recetas.get(c.ref);
    c.desglose = desglosarAtelier(r?.tipo === "atelier" && r.recetaRef ? r.recetaRef : c.ref) ?? c.desglose;
  }
  const insumosAtelier = new Map(catalogoAtelier.map((i) => [i.reemplaza ?? i.ref, i.costo]));
  for (const c of costos) {
    const r = recetas.get(c.ref);
    c.costoInsumos = r?.tipo === "atelier" ? (r.recetaRef ? insumosAtelier.get(r.recetaRef) ?? null : null)
      : r?.tipo === "tienda" ? (c.costo > 0 ? c.costo : null)
      : c.ref.startsWith("AT-") ? (insumosAtelier.get(c.ref) ?? null) : c.costo;
  }
  for (const c of costos) c.parteAtelier ??= parteAtelierDe(c.desglose);
  return { costos, vinculos: new Map(vinculos.map((v) => [v.clave, v.ref])) };
}
