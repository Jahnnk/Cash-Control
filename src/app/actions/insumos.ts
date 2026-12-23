"use server";

/**
 * Grupo → Insumos · Actions (fase 1, pedido de Jahnn, 24-nov-2026: «de aquí parte todo»).
 *
 * Junta en una sola lista lo que se sabe de cada insumo: precio vigente y su historial (insumos_precios),
 * categoría, crítico y nombre corregido (insumos_ficha), cuánto se gasta al mes a través de lo que venden las
 * cafeterías (desglose de la carta × unidades, últimos 3 meses cerrados), qué recetas de Atelier y qué
 * productos de la carta lo usan, el mejor precio de Proveedores, si está conectado con Producción y si está
 * archivado. Motor: lib/insumos-ficha.ts. Solo dirección.
 */

import { leerCartaConCostos, leerCatalogoCafeteria } from "@/lib/carta-sql";
import type { CostoPreparacion } from "@/lib/costos-preparaciones";
import { neon } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import { getSessionRole, requireFullSession } from "@/lib/session-access";
import { claveInsumo, leerArchivados, leerCatalogo, leerPreciosVigentes } from "@/lib/catalogo-costos-sql";
import { ARCHIVO_SISTEMA } from "@/lib/productos/precios-vigentes";
import { abrirAtelier, desglosador } from "@/lib/productos/desglose-recetas";
import { leerParejas } from "@/lib/insumos-parejas-sql";
import { leerDondeSeCompra, leerElegidos, mejoresPorInsumo, type OfertaInsumo, type ProductoConectado } from "@/lib/proveedores-sql";
import type { ProveedorElegido } from "@/lib/proveedores";
import type { MejorProveedor } from "@/lib/proveedores";
import { getRentabilidadProductos } from "@/app/actions/productos-panorama";
import { CAFETERIAS } from "@/lib/productos/cafeterias";
import { productosParaSimular } from "@/lib/productos/simulador-insumos";
import { preciosPorRevisar, type ResultadoRevision } from "@/lib/precios-por-revisar";
import { guardarGastoSiHaceFalta, leerComprasReales, leerTemporales } from "@/lib/precios-por-revisar-sql";
import {
  CATEGORIAS, categoriaDelSku, criticosPorGasto, esCritico, factorPresentacion, historialPorDia, mesesCerrados, ultimoCambio,
  unidadesPresentacion, type CambioPrecio, type Presentacion, type PuntoPrecio, type UnidadPresentacion,
} from "@/lib/insumos-ficha";

const sql = neon(process.env.DATABASE_URL!);

type Origen = "Atelier" | "Cafetería";

export type FichaInsumo = {
  origen: Origen;
  sku: string;
  nombre: string;
  /** El nombre del Excel cuando se corrigió aquí (null = no se corrigió). */
  nombreExcel: string | null;
  unidad: string;
  precio: number;
  /** Desde cuándo vale el precio. */
  fecha: string;
  delSistema: boolean;
  creadoAqui: boolean;
  categoria: string;
  /** La categoría se eligió aquí (no es la del Excel). */
  categoriaElegida: boolean;
  critico: boolean;
  /** La estrella puesta a mano (null = la decide el sistema). */
  criticoManual: boolean | null;
  criticoSugerido: boolean;
  /** Lo que se gasta al mes en este insumo por lo que venden las cafeterías (S/). */
  gastoMes: number;
  /** Su parte del gasto total en insumos (0–100). */
  pctGasto: number;
  /** Recetas de Atelier (preparaciones y productos) que lo llevan directo. */
  recetas: string[];
  /** Productos de la carta de las cafeterías que lo llevan. */
  productos: string[];
  proveedor: MejorProveedor | null;
  archivado: boolean;
  /** Atelier: conectado con un insumo de Producción. Cafetería: null (Producción es solo de Atelier). */
  produccion: boolean | null;
  historial: PuntoPrecio[];
  cambio: CambioPrecio | null;
  /** Cómo se compra (lata de 393 g); null = por la unidad de receta. */
  presentacion: Presentacion | null;
  /** Los proveedores que lo venden, con su último precio en la unidad del insumo (del más barato al más caro). */
  dondeSeCompra: OfertaInsumo[];
  /** El proveedor elegido y por qué (26-nov-2026); manda sobre el más barato. null = ninguno. */
  elegido: ProveedorElegido | null;
  /** Productos de proveedor conectados a este insumo (aunque todavía no tengan precio). */
  productosProveedor: ProductoConectado[];
  /** El mismo insumo en la otra lista (Atelier ↔ cafeterías): comparten categoría, crítico, nombre y presentación. */
  pareja: { origen: Origen; sku: string; precio: number } | null;
  /** Quién lo revisó y cuándo (sesiones de revisión con Luis). null = sin revisar. */
  revisado: { el: string; por: string } | null;
};

export type DatosInsumos = {
  insumos: FichaInsumo[];
  /** Meses con los que se estimó el gasto (YYYY-MM). */
  meses: string[];
  gastoTotalMes: number;
  categorias: string[];
  hoy: string;
  /** Precios por revisar (17-dic-2026): la receta contra el precio típico de las compras de Control de Caja. */
  revision: ResultadoRevision;
};

type Ficha = {
  origen: string; sku: string; categoria: string | null; critico: boolean | null; nombre: string | null;
  presentacion: string | null; presentacion_cantidad: number | null; presentacion_unidad: string | null;
  revisado_el: string | null; revisado_por: string | null;
};

const presentacionDe = (f: Ficha | undefined): Presentacion | null =>
  f?.presentacion && f.presentacion_cantidad && f.presentacion_unidad
    ? { nombre: f.presentacion, cantidad: Number(f.presentacion_cantidad), unidad: f.presentacion_unidad as UnidadPresentacion }
    : null;

const hoyLima = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Gasto mensual por insumo («origen|SKU»), promedio de los meses con ventas. Sale de las recetas del sistema; lo de
 * Atelier que lleva un producto de la cafetería (el pan del sánguche) cuenta en los insumos de Atelier, a su costo.
 */
async function gastoPorInsumo(meses: string[], atelier: CostoPreparacion[], cafeteria: CostoPreparacion[]): Promise<{ gasto: Map<string, number>; conDatos: string[] }> {
  const gasto = new Map<string, number>();
  const conDatos: string[] = [];
  const interno = new Map(cafeteria.filter((i) => i.tipo === "producto" && i.origen !== "sistema").map((i) => [i.ref, i.costo]));
  const desglosarAtelier = desglosador(atelier);
  const resultados = await Promise.all(meses.map((m) => getRentabilidadProductos(m, CAFETERIAS).catch(() => null)));
  resultados.forEach((r, i) => {
    if (!r?.ok || !r.data) return;
    conDatos.push(meses[i]);
    for (const p of productosParaSimular(r.data).productos) {
      // Lo de Atelier viene abierto en los insumos de Atelier; lo de la cafetería, en los suyos.
      const lineas = p.deAtelier ? p.desglose.map((x) => ({ ...x, deAtelier: true })) : abrirAtelier(p.desglose, (ref) => interno.get(ref) ?? null, desglosarAtelier);
      for (const x of lineas) {
        if (!x.sku?.trim()) continue;
        const origen: Origen = x.deAtelier ? "Atelier" : "Cafetería";
        const k = claveInsumo(origen, x.sku.split("·")[0]);
        gasto.set(k, (gasto.get(k) ?? 0) + x.costo * p.unidadesMes);
      }
    }
  });
  if (conDatos.length > 1) for (const [k, g] of gasto) gasto.set(k, g / conDatos.length);
  return { gasto, conDatos };
}

export async function getInsumos(): Promise<{ ok: true; datos: DatosInsumos } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  try {
    const hoy = hoyLima();
    const [{ vigentes }, fichas, archivados, catalogo, carta, mejores, parejas, fotos, catalogoCaf] = await Promise.all([
      leerPreciosVigentes(sql),
      (sql`SELECT origen, sku, categoria, critico, nombre, presentacion, presentacion_cantidad::float AS presentacion_cantidad, presentacion_unidad,
                  to_char(revisado_el AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS revisado_el, revisado_por FROM insumos_ficha` as unknown as Promise<Ficha[]>).catch(() => [] as Ficha[]),
      leerArchivados(sql),
      leerCatalogo(sql, 1),
      leerCartaConCostos(sql).then((x) => x.costos).catch(() => []),
      mejoresPorInsumo(sql).catch(() => new Map<string, MejorProveedor>()),
      (sql`SELECT cc_ref FROM recetas_produccion_parejas WHERE tipo = 'insumo'` as unknown as Promise<{ cc_ref: string | null }[]>).catch(() => []),
      (sql`SELECT fecha::text AS fecha, origen, sku, nombre, precio::float AS precio, archivo FROM insumos_precios
           WHERE fecha >= (CURRENT_DATE - INTERVAL '800 days')` as unknown as Promise<{ fecha: string; origen: string; sku: string; nombre: string; precio: number; archivo: string | null }[]>),
      leerCatalogoCafeteria(sql).catch(() => null),
    ]);
    const [donde, elegidos, gastos] = await Promise.all([
      leerDondeSeCompra(sql), leerElegidos(sql), gastoPorInsumo(mesesCerrados(hoy, 3), catalogo.efectivo, catalogoCaf?.efectivo ?? []),
    ]);

    const ficha = new Map(fichas.map((f) => [claveInsumo(f.origen, f.sku), f]));
    const conectados = new Set(parejas.filter((p) => p.cc_ref?.trim()).map((p) => p.cc_ref!.trim().toUpperCase()));

    // Historial y nombre de origen (el del Excel) de cada insumo.
    const filasPorInsumo = new Map<string, { fecha: string; precio: number; sistema: boolean }[]>();
    const nombreExcel = new Map<string, string>();
    for (const f of [...fotos].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
      const k = claveInsumo(f.origen, f.sku);
      filasPorInsumo.set(k, [...(filasPorInsumo.get(k) ?? []), { fecha: f.fecha, precio: f.precio, sistema: f.archivo === ARCHIVO_SISTEMA }]);
      if (f.archivo !== ARCHIVO_SISTEMA) nombreExcel.set(k, f.nombre);
      else if (!nombreExcel.has(k)) nombreExcel.set(k, f.nombre);
    }
    const parejas2 = await leerParejas(sql, vigentes, nombreExcel);
    const precioDe = new Map(vigentes.map((v) => [claveInsumo(v.origen, v.sku), v]));

    // Qué recetas de Atelier lo llevan directo.
    const recetas = new Map<string, Set<string>>();
    for (const item of catalogo.efectivo) {
      for (const ing of item.detalle?.ingredientes ?? []) {
        if (!ing.ref) continue;
        const k = claveInsumo("Atelier", ing.ref);
        recetas.set(k, (recetas.get(k) ?? new Set()).add(item.nombre));
      }
    }

    // Y qué recetas de las cafeterías (27-nov-2026: un insumo de cafetería usado en una receta salía «sin uso»).
    for (const item of catalogoCaf?.efectivo ?? []) {
      if (item.origen !== "sistema") continue;
      for (const ing of item.detalle?.ingredientes ?? []) {
        if (!ing.ref) continue;
        const k = claveInsumo("Cafetería", ing.ref);
        recetas.set(k, (recetas.get(k) ?? new Set()).add(item.nombre));
      }
    }

    // Qué productos de la carta lo llevan.
    const productos = new Map<string, Set<string>>();
    for (const c of carta) {
      const origen = c.ref.startsWith("AT-") ? "Atelier" : "Cafetería";
      for (const a of c.desglose ?? []) {
        if (!a.sku) continue;
        const k = claveInsumo(origen, a.sku.split("·")[0]);
        productos.set(k, (productos.get(k) ?? new Set()).add(c.nombreCarta ?? c.nombre));
      }
    }

    // Críticos sugeridos: entre los que no están archivados.
    const gastoActivos = new Map([...gastos.gasto].filter(([k]) => !archivados.has(k)));
    const sugeridos = criticosPorGasto(gastoActivos);
    const gastoTotalMes = [...gastoActivos.values()].reduce((t, g) => t + g, 0);

    const orden = (s: Set<string> | undefined) => [...(s ?? [])].sort((a, b) => a.localeCompare(b, "es"));
    const insumos: FichaInsumo[] = vigentes
      .filter((v): v is typeof v & { origen: Origen } => v.origen === "Atelier" || v.origen === "Cafetería")
      .map((v) => {
        const k = claveInsumo(v.origen, v.sku);
        const f = ficha.get(k);
        const gastoMes = gastoActivos.get(k) ?? 0;
        const historial = historialPorDia(filasPorInsumo.get(k) ?? []);
        const criticoSugerido = sugeridos.has(k);
        const excelNombre = nombreExcel.get(k) ?? v.nombre;
        return {
          origen: v.origen, sku: v.sku, nombre: v.nombre,
          nombreExcel: f?.nombre && f.nombre !== excelNombre ? excelNombre : null,
          unidad: v.unidad, precio: v.precio, fecha: v.fecha, delSistema: v.delSistema, creadoAqui: v.base == null && v.delSistema,
          categoria: f?.categoria || categoriaDelSku(v.sku), categoriaElegida: !!f?.categoria,
          critico: esCritico(f?.critico ?? null, criticoSugerido), criticoManual: f?.critico ?? null, criticoSugerido,
          gastoMes: r2(gastoMes), pctGasto: gastoTotalMes > 0 ? Math.round((gastoMes / gastoTotalMes) * 1000) / 10 : 0,
          recetas: orden(recetas.get(k)),
          productos: orden(productos.get(k)),
          proveedor: mejores.get(k) ?? null,
          archivado: archivados.has(k),
          produccion: v.origen === "Atelier" ? conectados.has(v.sku.trim().toUpperCase()) : null,
          historial,
          cambio: ultimoCambio(historial),
          presentacion: presentacionDe(f),
          dondeSeCompra: donde.ofertas.get(k) ?? [],
          elegido: elegidos.get(k) ?? null,
          productosProveedor: donde.conectados.get(k) ?? [],
          revisado: f?.revisado_el ? { el: f.revisado_el, por: f.revisado_por ?? '' } : null,
          pareja: (() => {
            const kp = parejas2.get(k);
            const p = kp ? precioDe.get(kp) : undefined;
            return p && (p.origen === "Atelier" || p.origen === "Cafetería") ? { origen: p.origen, sku: p.sku, precio: p.precio } : null;
          })(),
        };
      });

    const categorias = [...new Set([...CATEGORIAS, ...insumos.map((i) => i.categoria)])].sort((a, b) => a.localeCompare(b, "es"));
    // Precios por revisar: el gasto se guarda (como mucho una vez al día) para el aviso del Inicio.
    const [compras, temporales] = await Promise.all([leerComprasReales(sql, hoy), leerTemporales(sql), guardarGastoSiHaceFalta(sql, gastoActivos)]);
    const revision = preciosPorRevisar(
      insumos.filter((i) => !i.archivado).map((i) => ({ origen: i.origen, sku: i.sku, nombre: i.nombre, unidad: i.unidad, categoria: i.categoria, precio: i.precio, gastoMes: i.gastoMes })),
      compras, hoy, temporales,
    );
    return { ok: true, datos: { insumos, meses: gastos.conDatos, gastoTotalMes: r2(gastoTotalMes), categorias, hoy, revision } };
  } catch (e) {
    console.error("[getInsumos] failed:", e);
    return { ok: false, error: "No se pudo leer la lista de insumos." };
  }
}

/**
 * Guarda lo que se decide de un insumo en su ficha: categoría, crítico (true/false a mano, null = que decida el
 * sistema), nombre corregido (null = el del Excel) y presentación de compra (null = por la unidad de receta).
 * Solo cambia los campos que vienen. Lo mismo se guarda en su pareja de la otra lista (el mismo insumo que compra
 * el otro lado): son datos del insumo, no del que lo compra. El precio NO se comparte. Solo dirección.
 */
export async function guardarFichaInsumo(input: {
  origen: string;
  sku: string;
  categoria?: string | null;
  critico?: boolean | null;
  nombre?: string | null;
  presentacion?: Presentacion | null;
}): Promise<{ ok: true; pareja: boolean } | { ok: false; error: string }> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const { vigentes } = await leerPreciosVigentes(sql);
  const v = vigentes.find((x) => x.origen === input?.origen && x.sku === input?.sku);
  if (!v) return { ok: false, error: "No encontré ese insumo en la lista." };

  const limpio = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const tocaCategoria = input.categoria !== undefined;
  const tocaCritico = input.critico !== undefined;
  const tocaNombre = input.nombre !== undefined;
  const tocaPresentacion = input.presentacion !== undefined;
  const categoria = input.categoria == null ? null : limpio(input.categoria, 60) || null;
  const critico = input.critico === true ? true : input.critico === false ? false : null;
  const nombre = input.nombre == null ? null : limpio(input.nombre, 120) || null;
  if (tocaNombre && nombre != null && nombre.length < 2) return { ok: false, error: "Escribe el nombre." };
  if (tocaCritico && input.critico !== null && typeof input.critico !== "boolean") return { ok: false, error: "Valor inválido." };

  let pres: Presentacion | null = null;
  if (tocaPresentacion && input.presentacion) {
    const p = input.presentacion;
    pres = { nombre: limpio(p.nombre, 40).toLowerCase(), cantidad: Math.round(Number(p.cantidad) * 10000) / 10000, unidad: p.unidad };
    if (pres.nombre.length < 2) return { ok: false, error: "Escribe cómo se compra (lata, bolsa, caja…)." };
    if (!(pres.cantidad > 0) || pres.cantidad > 1_000_000) return { ok: false, error: "Escribe cuánto trae, mayor que cero." };
    if (factorPresentacion(v.unidad, pres) == null) {
      return { ok: false, error: `Este insumo va por ${v.unidad}: lo que trae tiene que estar en ${unidadesPresentacion(v.unidad).join(" o ")}.` };
    }
  }

  const quien = role.nombre ?? (role.quien === "kelly" ? "Kelly" : "Jahnn");
  const guardarEn = async (origen: string, sku: string, unidad: string) => {
    const conPres = tocaPresentacion && (pres == null || factorPresentacion(unidad, pres) != null);
    const pr = conPres ? pres : null;
    await sql`
      INSERT INTO insumos_ficha (origen, sku, categoria, critico, nombre, presentacion, presentacion_cantidad, presentacion_unidad, actualizado_por)
      VALUES (${origen}, ${sku}, ${tocaCategoria ? categoria : null}, ${tocaCritico ? critico : null}, ${tocaNombre ? nombre : null},
              ${pr?.nombre ?? null}, ${pr?.cantidad ?? null}, ${pr?.unidad ?? null}, ${quien})
      ON CONFLICT (origen, sku) DO UPDATE SET
        categoria = CASE WHEN ${tocaCategoria}::boolean THEN EXCLUDED.categoria ELSE insumos_ficha.categoria END,
        critico   = CASE WHEN ${tocaCritico}::boolean   THEN EXCLUDED.critico   ELSE insumos_ficha.critico   END,
        nombre    = CASE WHEN ${tocaNombre}::boolean    THEN EXCLUDED.nombre    ELSE insumos_ficha.nombre    END,
        presentacion          = CASE WHEN ${conPres}::boolean THEN EXCLUDED.presentacion          ELSE insumos_ficha.presentacion          END,
        presentacion_cantidad = CASE WHEN ${conPres}::boolean THEN EXCLUDED.presentacion_cantidad ELSE insumos_ficha.presentacion_cantidad END,
        presentacion_unidad   = CASE WHEN ${conPres}::boolean THEN EXCLUDED.presentacion_unidad   ELSE insumos_ficha.presentacion_unidad   END,
        actualizado_por = EXCLUDED.actualizado_por, actualizado_el = now()`;
  };
  try {
    await guardarEn(v.origen, v.sku, v.unidad);
    const kp = (await leerParejas(sql, vigentes)).get(claveInsumo(v.origen, v.sku));
    const p = kp ? vigentes.find((x) => claveInsumo(x.origen, x.sku) === kp) : undefined;
    if (p) await guardarEn(p.origen, p.sku, p.unidad);
    revalidatePath("/grupo/insumos");
    if (tocaNombre) revalidatePath("/grupo/recetas");
    return { ok: true, pareja: !!p };
  } catch (e) {
    console.error("[guardarFichaInsumo] failed:", e);
    return { ok: false, error: "No se pudo guardar. Intenta de nuevo." };
  }
}

/**
 * Marca (o desmarca) un insumo como revisado por quien está en la sesión, con la fecha de hoy. Va por lista: cada
 * lado tiene su precio. Solo dirección.
 */
export async function marcarRevisado(input: { origen: string; sku: string; revisado: boolean }): Promise<{ ok: true; revisado: { el: string; por: string } | null } | { ok: false; error: string }> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const { vigentes } = await leerPreciosVigentes(sql);
  const v = vigentes.find((x) => x.origen === input?.origen && x.sku === input?.sku);
  if (!v) return { ok: false, error: "No encontré ese insumo en la lista." };
  const quien = role.nombre ?? (role.quien === "kelly" ? "Kelly" : "Jahnn");
  try {
    if (input.revisado) {
      await sql`
        INSERT INTO insumos_ficha (origen, sku, actualizado_por, revisado_el, revisado_por)
        VALUES (${v.origen}, ${v.sku}, ${quien}, now(), ${quien})
        ON CONFLICT (origen, sku) DO UPDATE SET revisado_el = now(), revisado_por = EXCLUDED.revisado_por`;
    } else {
      await sql`UPDATE insumos_ficha SET revisado_el = NULL, revisado_por = NULL WHERE origen = ${v.origen} AND sku = ${v.sku}`;
    }
  } catch (e) {
    console.error("[marcarRevisado] failed:", e);
    return { ok: false, error: "No se pudo guardar. Intenta de nuevo." };
  }
  return { ok: true, revisado: input.revisado ? { el: hoyLima(), por: quien } : null };
}
