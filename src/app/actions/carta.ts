"use server";

/**
 * Carta de las cafeterías en el sistema · Actions (fase 2a de «la carta vive en el sistema», 18-nov-2026).
 *
 * Jahnn cambia aquí el precio de carta, el precio interno de lo que hace Atelier y la sección, sin tocar ni
 * volver a subir el Excel de pricing. Los cambios viven en carta_sistema y ganan sobre el Excel (motor:
 * lib/productos/carta-sistema.ts; lectura única: lib/carta-sql.ts). Retirar de la carta usa el mismo
 * «archivar» de Productos (un solo concepto). Solo dirección.
 */

import { neon } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import { getSessionRole, requireFullSession } from "@/lib/session-access";
import { leerCambiosCarta, leerCartaConCostos } from "@/lib/carta-sql";
import { archivoDeCarta } from "@/lib/productos/carta-archivo";
import { CLAVE_ORDEN_CARTA, limpiarOrden, validarOrden, type OrdenCarta } from "@/lib/productos/carta-orden";
import { marcaDe, precioValido, type MarcaSistema } from "@/lib/productos/carta-sistema";
import { claveByte, enlazarCosto } from "@/lib/productos/costos-carta";
import { ORIGEN_DE, erroresDeAlta, refNueva, type LineaTienda, type RecetaCarta } from "@/lib/productos/receta-carta";
import { claveInsumo, leerArchivados, leerCatalogo, leerPreciosVigentes } from "@/lib/catalogo-costos-sql";
import type { PrecioVigente } from "@/lib/productos/precios-vigentes";
import type { CostoPreparacion } from "@/lib/costos-preparaciones";

const sql = neon(process.env.DATABASE_URL!);

export type ProductoCarta = {
  ref: string;
  nombre: string;
  seccion: string | null;
  origen: string | null;
  enCarta: boolean | null;
  /** De temporada: meses en que se vende (1–12); null = todo el año. */
  temporada?: number[] | null;
  /** Precio de carta (S/). */
  precio: number | null;
  /** Lo que le cuesta a la cafetería: su receta, o el precio interno de Atelier / de compra. */
  costo: number;
  /** Costo en insumos (en lo de Atelier, lo que le cuesta a Atelier). */
  costoInsumos: number | null;
  /** Lo que trae el Excel, para mostrar el cambio. */
  excel: { precio: number | null; costo: number; seccion: string | null } | null;
  marca: MarcaSistema;
  actualizadoEl: string | null;
  /** Solo productos nuevos (fase 2b): su receta, para editarlo. */
  receta: RecetaCarta | null;
  /** Nombres con que Byte lo vendió en los últimos 3 meses, y si están archivados en Productos. */
  byte: { nombre: string; clave: string; archivado: boolean }[];
  /** Archivado (ya no se vende): no sale en la carta. Y las claves que hay que quitar para devolverlo. */
  retirado: boolean;
  clavesArchivo: string[];
  /** Parte del costo que son productos de Atelier (AT-) a precio interno, según su desglose (0–1). */
  parteAtelier?: number;
};

const mesLima = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 7);
function mesesAtras(n: number): string[] {
  const [y, m] = mesLima().split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export async function getCarta(): Promise<{ ok: true; productos: ProductoCarta[]; secciones: string[]; orden: OrdenCarta | null } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  try {
    const [{ costos, vinculos }, cambios, excel, ventas, archivados, orden] = await Promise.all([
      leerCartaConCostos(sql),
      leerCambiosCarta(sql),
      (sql`SELECT ref, precio::float AS precio, costo::float AS costo, seccion FROM costos_carta` as unknown as Promise<{ ref: string; precio: number | null; costo: number; seccion: string | null }[]>).catch(() => []),
      (sql`SELECT product_name_raw AS nombre, SUM(units)::float AS u, SUM(revenue)::float AS r FROM product_month_sales
           WHERE business_id IN (2, 3) AND month = ANY(${mesesAtras(3)}::text[]) GROUP BY 1` as unknown as Promise<{ nombre: string; u: number; r: number }[]>).catch(() => []),
      (sql`SELECT clave FROM productos_archivados` as unknown as Promise<{ clave: string }[]>).catch(() => []),
      // null = no se pudo leer: la carta sale por nombre y no se deja arrastrar (pisaría el orden guardado).
      (sql`SELECT value FROM app_settings WHERE key = ${CLAVE_ORDEN_CARTA}` as unknown as Promise<{ value: unknown }[]>).then((r) => limpiarOrden(r[0]?.value)).catch(() => null),
    ]);
    const porRefCambio = new Map(cambios.map((c) => [c.ref, c]));
    const porRefExcel = new Map(excel.map((e) => [e.ref, e]));
    const arch = new Set(archivados.map((a) => a.clave));
    const byte = new Map<string, ProductoCarta["byte"]>();
    for (const v of ventas) {
      const nombre = v.nombre.replace(/\s*\((Fonavi|Centro)\)\s*$/i, "").trim();
      const e = enlazarCosto(nombre, costos, vinculos, v.u > 0 ? v.r / v.u : null);
      if (!e) continue;
      const clave = claveByte(nombre);
      const lista = byte.get(e.item.ref) ?? [];
      if (!lista.some((x) => x.clave === clave)) lista.push({ nombre, clave, archivado: arch.has(clave) });
      byte.set(e.item.ref, lista);
    }
    const productos: ProductoCarta[] = costos
      .filter((c) => c.precio !== null || porRefCambio.get(c.ref)?.nuevo)
      .map((c) => {
        const cambio = porRefCambio.get(c.ref);
        const ex = porRefExcel.get(c.ref);
        const archivo = archivoDeCarta(c, byte.get(c.ref) ?? [], arch);
        return {
          ref: c.ref, nombre: c.nombreCarta ?? c.nombre, seccion: c.seccion ?? null, origen: c.origen ?? null, enCarta: c.enCarta ?? null,
          temporada: c.temporada ?? null,
          precio: c.precio, costo: c.costo, costoInsumos: c.costoInsumos ?? null,
          excel: ex ? { precio: ex.precio, costo: ex.costo, seccion: ex.seccion } : null,
          marca: marcaDe(cambio), actualizadoEl: cambio?.actualizadoEl ?? null, receta: cambio?.nuevo ? cambio.receta ?? null : null,
          byte: (byte.get(c.ref) ?? []).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
          retirado: archivo.retirado, clavesArchivo: archivo.claves,
          parteAtelier: c.parteAtelier ?? 0,
        };
      })
      // Lo que está fuera de la carta (exhibidor) va al final.
      .sort((a, b) => Number(!a.seccion) - Number(!b.seccion) || (a.seccion ?? "").localeCompare(b.seccion ?? "", "es") || a.nombre.localeCompare(b.nombre, "es"));
    const secciones = [...new Set(costos.map((c) => c.seccion).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b, "es"));
    return { ok: true, productos, secciones, orden };
  } catch (e) {
    console.error("[getCarta] failed:", e);
    return { ok: false, error: "No se pudo leer la carta." };
  }
}

/**
 * Guarda los cambios de un producto. Cada campo: un valor = lo pone el sistema; null = vuelve a lo del Excel.
 * El costo solo se cambia en lo que la cafetería no prepara (precio interno de Atelier o de compra): lo que se
 * prepara en la cafetería sale de su receta.
 */
export async function guardarCambioCarta(input: { ref: string; precio: number | null; costo: number | null; seccion: string | null }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  const ref = typeof input?.ref === "string" ? input.ref.trim() : "";
  const { costos } = await leerCartaConCostos(sql);
  const item = costos.find((c) => c.ref === ref);
  if (!item) return { ok: false, error: "No encontré ese producto en la carta." };
  const precio = input.precio == null ? null : Math.round(Number(input.precio) * 100) / 100;
  const costo = input.costo == null ? null : Math.round(Number(input.costo) * 10000) / 10000;
  const seccion = typeof input.seccion === "string" && input.seccion.trim() ? input.seccion.trim().slice(0, 60) : null;
  if (precio !== null && !precioValido(precio)) return { ok: false, error: "Escribe un precio de carta mayor que cero." };
  if (costo !== null && !precioValido(costo)) return { ok: false, error: "Escribe un precio interno mayor que cero." };
  if (costo !== null && item.origen === "Cafetería") return { ok: false, error: "Lo que se prepara en la cafetería toma el costo de su receta." };
  const anterior = (await leerCambiosCarta(sql)).find((c) => c.ref === ref);
  try {
    if (precio === null && costo === null && seccion === null && !anterior?.nuevo && !anterior?.nombreCarta) {
      await sql`DELETE FROM carta_sistema WHERE ref = ${ref}`;
    } else {
      await sql`
        INSERT INTO carta_sistema (ref, precio, costo, seccion)
        VALUES (${ref}, ${precio}, ${costo}, ${seccion})
        ON CONFLICT (ref) DO UPDATE SET precio = EXCLUDED.precio, costo = EXCLUDED.costo, seccion = EXCLUDED.seccion, actualizado_el = NOW()`;
    }
  } catch (e) {
    console.error("[guardarCambioCarta] failed:", e);
    return { ok: false, error: "No se pudo guardar el cambio." };
  }
  revalidatePath("/grupo/recetas");
  revalidatePath("/grupo/direccion");
  revalidatePath("/grupo/productos");
  return { ok: true };
}

/**
 * Cambia UN precio de venta desde la ruta de precios (fase 2 de «unificar pricing», 25-nov-2026): el interno o
 * el de carta en la carta de las cafeterías (sin tocar lo demás que ya estaba cambiado), o el B2B en precios_b2b.
 * Vale desde ya en todo el sistema (Recetas, Productos, Precios). Solo dirección.
 */
/**
 * Hasta dónde llega la venta de algo de Atelier (29-nov-2026, pedido de Jahnn): las cafeterías siempre; público
 * final y clientes B2B solo si se marca. La ruta de precios oculta lo que no aplica. ref = la de precios_internos.
 */
export async function guardarAlcanceVenta(input: { ref: string; publico: boolean; b2b: boolean }): Promise<{ ok: true } | { ok: false; error: string }> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const ref = typeof input?.ref === "string" ? input.ref.trim().slice(0, 40) : "";
  if (!ref) return { ok: false, error: "Falta la receta del producto." };
  const quien = role.nombre ?? (role.quien === "kelly" ? "Kelly" : "Jahnn");
  try {
    await sql`
      INSERT INTO alcance_venta (ref, publico, b2b, actualizado_por) VALUES (${ref}, ${!!input.publico}, ${!!input.b2b}, ${quien})
      ON CONFLICT (ref) DO UPDATE SET publico = EXCLUDED.publico, b2b = EXCLUDED.b2b, actualizado_por = EXCLUDED.actualizado_por, actualizado_el = now()`;
  } catch (e) {
    console.error("[guardarAlcanceVenta]", e);
    return { ok: false, error: "No se pudo guardar hasta dónde llega la venta." };
  }
  revalidatePath("/grupo/recetas");
  return { ok: true };
}

export async function guardarPrecioVenta(input: {
  campo: "interno" | "carta" | "b2b";
  /** Para interno y carta: el producto en la carta. */
  cartaRef?: string | null;
  /** Para B2B: la receta de Atelier (la del Excel si la versión del sistema la reemplaza). */
  b2bRef?: string | null;
  precio: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const precio = Math.round(Number(input?.precio) * 100) / 100;
  if (!precioValido(precio)) return { ok: false, error: "Escribe un precio mayor que cero." };
  if (input.campo === "b2b") {
    const ref = typeof input.b2bRef === "string" ? input.b2bRef.trim().slice(0, 40) : "";
    if (!ref) return { ok: false, error: "Falta la receta del producto." };
    const quien = role.nombre ?? (role.quien === "kelly" ? "Kelly" : "Jahnn");
    try {
      await sql`
        INSERT INTO precios_b2b (ref, precio, actualizado_por) VALUES (${ref}, ${precio}, ${quien})
        ON CONFLICT (ref) DO UPDATE SET precio = EXCLUDED.precio, actualizado_por = EXCLUDED.actualizado_por, actualizado_el = now()`;
    } catch (e) {
      console.error("[guardarPrecioVenta:b2b]", e);
      return { ok: false, error: "No se pudo guardar el precio B2B." };
    }
    revalidatePath("/grupo/recetas");
    return { ok: true };
  }
  if (input.campo !== "interno" && input.campo !== "carta") return { ok: false, error: "Precio inválido." };
  // Precio interno de algo de Atelier que no está en la carta (frosting en manga, sub-receta): va a precios_internos.
  if (input.campo === "interno" && !(typeof input.cartaRef === "string" && input.cartaRef.trim())) {
    const ref = typeof input.b2bRef === "string" ? input.b2bRef.trim().slice(0, 40) : "";
    if (!ref) return { ok: false, error: "Falta la receta del producto." };
    const quien = role.nombre ?? (role.quien === "kelly" ? "Kelly" : "Jahnn");
    try {
      await sql`
        INSERT INTO precios_internos (ref, precio, actualizado_por) VALUES (${ref}, ${precio}, ${quien})
        ON CONFLICT (ref) DO UPDATE SET precio = EXCLUDED.precio, actualizado_por = EXCLUDED.actualizado_por, actualizado_el = now()`;
    } catch (e) {
      console.error("[guardarPrecioVenta:interno]", e);
      return { ok: false, error: /precios_internos.*does not exist/i.test(String(e)) ? "Falta crear la tabla de precios internos." : "No se pudo guardar el precio interno." };
    }
    revalidatePath("/grupo/recetas");
    return { ok: true };
  }
  const ref = typeof input.cartaRef === "string" ? input.cartaRef.trim() : "";
  if (!ref) return { ok: false, error: "No está en la carta: agrégalo en Carta de las cafeterías." };
  const anterior = (await leerCambiosCarta(sql)).find((c) => c.ref === ref);
  return guardarCambioCarta({
    ref,
    precio: input.campo === "carta" ? precio : anterior?.precio ?? null,
    costo: input.campo === "interno" ? precio : anterior?.costo ?? null,
    seccion: anterior?.seccion ?? null,
  });
}

/**
 * La sección de un producto de la carta, desde la ficha única (fase 3, 25-nov-2026). Los precios que ya tenga
 * cambiados en el sistema se quedan; si la sección es la misma del Excel, se guarda como «la del Excel».
 */
export async function guardarSeccionCarta(input: { cartaRef: string; seccion: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  const ref = typeof input?.cartaRef === "string" ? input.cartaRef.trim() : "";
  const nueva = typeof input?.seccion === "string" ? input.seccion.replace(/\s+/g, " ").trim() : "";
  if (!ref) return { ok: false, error: "No está en la carta." };
  if (nueva.length < 2) return { ok: false, error: "Escribe la sección." };
  const [anterior, excel] = await Promise.all([
    leerCambiosCarta(sql).then((c) => c.find((x) => x.ref === ref)),
    (sql`SELECT seccion FROM costos_carta WHERE ref = ${ref}` as unknown as Promise<{ seccion: string | null }[]>).then((r) => r[0]?.seccion ?? null).catch(() => null),
  ]);
  return guardarCambioCarta({
    ref,
    precio: anterior?.precio ?? null,
    costo: anterior?.costo ?? null,
    seccion: !anterior?.nuevo && excel && excel.trim() === nueva ? null : nueva,
  });
}

/** «Dónde se vende» (10-dic-2026): mesa y mostrador, o solo mostrador (fuera de la carta impresa). */
export async function guardarDondeSeVende(input: { cartaRef: string; soloMostrador: boolean; temporada?: number[] | null }): Promise<{ ok: true } | { ok: false; error: string }> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const ref = typeof input?.cartaRef === "string" ? input.cartaRef.trim() : "";
  if (!ref) return { ok: false, error: "No está en la carta." };
  // De temporada (11-dic-2026): meses 1–12, sin repetir; con meses = solo mostrador.
  const meses = Array.isArray(input.temporada) ? [...new Set(input.temporada.map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b) : [];
  if (Array.isArray(input.temporada) && meses.length === 0) return { ok: false, error: "Elige al menos un mes." };
  const temporada = meses.length > 0 ? meses : null;
  const solo = temporada ? true : input.soloMostrador === true;
  try {
    await sql`INSERT INTO donde_se_vende (ref, solo_mostrador, temporada, actualizado_por) VALUES (${ref}, ${solo}, ${temporada}, ${role.quien ?? null})
      ON CONFLICT (ref) DO UPDATE SET solo_mostrador = EXCLUDED.solo_mostrador, temporada = EXCLUDED.temporada, actualizado_por = EXCLUDED.actualizado_por, actualizado_el = NOW()`;
  } catch (e) {
    console.error("[guardarDondeSeVende] failed:", e);
    return { ok: false, error: "No se pudo guardar dónde se vende." };
  }
  revalidatePath("/grupo/carta");
  return { ok: true };
}

/**
 * El orden de los productos de UNA sección, al arrastrarlos en La carta (1-ene-2027). Una sola consulta: se junta con
 * lo ya guardado de las otras secciones dentro de la base. Solo dirección.
 */
export async function guardarOrdenCarta(input: { seccion: string; refs: string[] }): Promise<{ ok: true } | { ok: false; error: string }> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo la dirección puede cambiar el orden de la carta." };
  const orden = validarOrden(input?.seccion, input?.refs);
  if (!orden) return { ok: false, error: "No se pudo leer el nuevo orden." };
  const quien = role.nombre ?? (role.quien === "kelly" ? "Kelly" : "Jahnn");
  try {
    await sql`INSERT INTO app_settings (key, value, updated_at, updated_by)
              VALUES (${CLAVE_ORDEN_CARTA}, ${JSON.stringify({ [orden.seccion]: orden.refs })}::jsonb, now(), ${quien})
              ON CONFLICT (key) DO UPDATE SET value = app_settings.value || EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`;
  } catch (e) {
    console.error("[guardarOrdenCarta] failed:", e);
    return { ok: false, error: "No se guardó el nuevo orden." };
  }
  return { ok: true };
}

/** Quita los cambios hechos en el sistema a un producto del Excel: vuelve su precio, precio interno y sección del Excel. */
export async function volverCartaAlExcel(cartaRef: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  const ref = typeof cartaRef === "string" ? cartaRef.trim() : "";
  const anterior = (await leerCambiosCarta(sql)).find((x) => x.ref === ref);
  if (!anterior) return { ok: true };
  if (anterior.nuevo) return { ok: false, error: "Es un producto creado en el sistema: no tiene datos del Excel." };
  try {
    await sql`DELETE FROM carta_sistema WHERE ref = ${ref} AND nuevo = false`;
  } catch (e) {
    console.error("[volverCartaAlExcel] failed:", e);
    return { ok: false, error: "No se pudo guardar el cambio." };
  }
  revalidatePath("/grupo/recetas");
  revalidatePath("/grupo/direccion");
  revalidatePath("/grupo/productos");
  return { ok: true };
}

/**
 * El nombre que se lee en la carta, desde la ficha (1-ene-2027, pedido de Jahnn). No cambia el nombre de la receta ni
 * el de Byte, y Byte se sigue enlazando con el nombre de antes (costos-carta.ts, nombreParaEnlazar).
 */
export async function guardarNombreCarta(input: { cartaRef: string; nombre: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  const ref = typeof input?.cartaRef === "string" ? input.cartaRef.trim() : "";
  const nombre = typeof input?.nombre === "string" ? input.nombre.replace(/\s+/g, " ").trim() : "";
  if (nombre.length < 2) return { ok: false, error: "Escribe el nombre." };
  if (nombre.length > 80) return { ok: false, error: "El nombre es muy largo: máximo 80 letras." };
  try {
    const [cambios, excel] = await Promise.all([
      leerCambiosCarta(sql),
      sql`SELECT COALESCE(nombre_carta, nombre) AS nombre FROM costos_carta WHERE ref = ${ref}` as unknown as Promise<{ nombre: string }[]>,
    ]);
    const nuevo = cambios.some((c) => c.ref === ref && c.nuevo);
    if (!nuevo && excel.length === 0) return { ok: false, error: "No encontré ese producto en la carta." };
    // El mismo del Excel = sin cambio propio.
    const valor = !nuevo && excel[0].nombre.trim() === nombre ? null : nombre;
    await sql`INSERT INTO carta_sistema (ref, nombre_carta) VALUES (${ref}, ${valor})
      ON CONFLICT (ref) DO UPDATE SET nombre_carta = EXCLUDED.nombre_carta, actualizado_el = NOW()`;
    if (valor === null) await sql`DELETE FROM carta_sistema WHERE ref = ${ref} AND nuevo = false AND nombre IS NULL AND nombre_carta IS NULL AND seccion IS NULL AND precio IS NULL AND costo IS NULL`;
  } catch (e) {
    console.error("[guardarNombreCarta] failed:", e);
    return { ok: false, error: "No se pudo guardar el nombre." };
  }
  revalidatePath("/grupo/recetas");
  revalidatePath("/grupo/direccion");
  revalidatePath("/grupo/productos");
  return { ok: true };
}

export type OpcionesAlta = {
  /** Lo que compra la cafetería, con su precio vigente. */
  insumos: { sku: string; nombre: string; unidad: string; precio: number; archivado: boolean }[];
  /** Lo que la cafetería le compra a Atelier, a su precio interno. */
  deAtelier: { ref: string; nombre: string; costo: number }[];
  /** Las recetas de Atelier (Excel + sistema), para enlazar un postre nuevo y conocer su costo en insumos. */
  recetasAtelier: { ref: string; nombre: string; costo: number }[];
};

/** Lo que hace falta para armar un producto nuevo (fase 2b). Solo dirección. */
export async function getOpcionesAlta(): Promise<{ ok: true; data: OpcionesAlta } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  try {
    const [{ vigentes }, { costos }, catalogo, archivados] = await Promise.all([leerPreciosVigentes(sql), leerCartaConCostos(sql), leerCatalogo(sql, 1), leerArchivados(sql)]);
    const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, "es");
    return {
      ok: true,
      data: {
        insumos: vigentes.filter((v) => v.origen === "Cafetería").map((v) => ({ sku: v.sku, nombre: v.nombre, unidad: v.unidad, precio: v.precio, archivado: archivados.has(claveInsumo(v.origen, v.sku)) })).sort(porNombre),
        deAtelier: costos.filter((c) => c.ref.startsWith("AT-") && c.costo > 0).map((c) => ({ ref: c.ref, nombre: c.nombreCarta ?? c.nombre, costo: c.costo })).sort(porNombre),
        recetasAtelier: catalogo.efectivo.filter((i) => i.tipo === "producto").map((i) => ({ ref: i.ref, nombre: i.nombre, costo: i.costo })).sort(porNombre),
      },
    };
  } catch (e) {
    console.error("[getOpcionesAlta] failed:", e);
    return { ok: false, error: "No se pudo leer la lista de insumos." };
  }
}

const UNIDADES_LINEA = new Set(["g", "kg", "ml", "l", "und"]);

function limpiarReceta(r: RecetaCarta | null | undefined): RecetaCarta | null {
  if (!r || typeof r !== "object") return null;
  if (r.tipo === "reventa") return { tipo: "reventa" };
  if (r.tipo === "atelier") return { tipo: "atelier", recetaRef: typeof r.recetaRef === "string" && r.recetaRef.trim() ? r.recetaRef.trim().slice(0, 40) : null };
  if (r.tipo !== "tienda" || !Array.isArray(r.lineas)) return null;
  const lineas: LineaTienda[] = r.lineas.slice(0, 60)
    .filter((l) => l && (l.tipo === "insumo" || l.tipo === "atelier") && typeof l.ref === "string" && l.ref.trim())
    .map((l) => ({
      tipo: l.tipo, ref: l.ref.trim().slice(0, 40), nombre: String(l.nombre ?? "").slice(0, 120),
      cantidad: Number(l.cantidad), unidad: l.tipo === "atelier" ? "und" : UNIDADES_LINEA.has(l.unidad) ? l.unidad : "g",
    }));
  const merma = Number(r.merma);
  return { tipo: "tienda", porciones: Number(r.porciones), merma: Number.isFinite(merma) ? Math.min(Math.max(merma, 0), 0.95) : 0, lineas };
}

/**
 * Crea (sin ref) o corrige (con ref) un producto nuevo de la carta. Vale desde ya en Productos, Precios y el
 * simulador; Byte lo enlaza solo por el nombre cuando empiece a venderse. Solo dirección.
 */
export async function guardarProductoNuevo(input: {
  ref: string | null; nombre: string; seccion: string | null; precio: number | null; costo: number | null; receta: RecetaCarta;
}): Promise<{ ok: true; ref: string } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  const receta = limpiarReceta(input?.receta);
  if (!receta) return { ok: false, error: "Elige cómo se hace el producto." };
  const nombre = typeof input.nombre === "string" ? input.nombre.trim().slice(0, 120) : "";
  const precio = input.precio == null ? null : Math.round(Number(input.precio) * 100) / 100;
  const costo = receta.tipo === "tienda" || input.costo == null ? null : Math.round(Number(input.costo) * 10000) / 10000;
  const errores = erroresDeAlta({ nombre, precio, costo, receta });
  if (errores.length > 0) return { ok: false, error: errores[0] };
  if (precio !== null && !precioValido(precio)) return { ok: false, error: "El precio de carta no es válido." };
  if (costo !== null && !precioValido(costo)) return { ok: false, error: "El costo no es válido." };
  const seccion = typeof input.seccion === "string" && input.seccion.trim() ? input.seccion.trim().slice(0, 60) : null;
  try {
    const cambios = await leerCambiosCarta(sql);
    let ref = typeof input.ref === "string" ? input.ref.trim() : "";
    if (ref) {
      if (!cambios.some((c) => c.ref === ref && c.nuevo)) return { ok: false, error: "Solo se corrigen aquí los productos creados en el sistema." };
      // Si cambia de clase (tienda ↔ Atelier), la ref ya no calza: se le da una nueva.
      if ((receta.tipo === "atelier") !== ref.startsWith("AT-")) {
        await sql`DELETE FROM carta_sistema WHERE ref = ${ref} AND nuevo = true`;
        ref = "";
      }
    }
    if (!ref) {
      const { costos } = await leerCartaConCostos(sql);
      ref = refNueva(receta.tipo, [...costos.map((c) => c.ref), ...cambios.map((c) => c.ref)]);
    }
    await sql`
      INSERT INTO carta_sistema (ref, nombre, nombre_carta, seccion, origen, categoria, precio, costo, receta, nuevo)
      VALUES (${ref}, ${nombre}, ${nombre}, ${seccion}, ${ORIGEN_DE[receta.tipo]}, ${seccion?.toUpperCase() ?? null}, ${precio}, ${costo}, ${JSON.stringify(receta)}::jsonb, true)
      ON CONFLICT (ref) DO UPDATE SET nombre = EXCLUDED.nombre, nombre_carta = EXCLUDED.nombre_carta, seccion = EXCLUDED.seccion,
        origen = EXCLUDED.origen, categoria = EXCLUDED.categoria, precio = EXCLUDED.precio, costo = EXCLUDED.costo,
        receta = EXCLUDED.receta, nuevo = true, actualizado_el = NOW()`;
    revalidatePath("/grupo/recetas");
    revalidatePath("/grupo/direccion");
    revalidatePath("/grupo/productos");
    return { ok: true, ref };
  } catch (e) {
    console.error("[guardarProductoNuevo] failed:", e);
    return { ok: false, error: "No se pudo guardar el producto." };
  }
}

/**
 * Producto nuevo de la carta para una receta de Recetas Cafeterías (28-nov-2026: un solo botón «Nueva receta»).
 * Crea solo la fila de la carta (nombre, sección, precio al público); el costo sale de la receta que la reemplaza.
 */
export async function crearProductoCartaCafeteria(input: { nombre: string; seccion: string | null; precio: number | null }): Promise<{ ok: true; ref: string } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  const nombre = typeof input?.nombre === "string" ? input.nombre.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (nombre.length < 2) return { ok: false, error: "Ponle nombre al producto." };
  const precio = input.precio == null ? null : Math.round(Number(input.precio) * 100) / 100;
  if (precio !== null && !precioValido(precio)) return { ok: false, error: "El precio de carta no es válido." };
  const seccion = typeof input.seccion === "string" && input.seccion.trim() ? input.seccion.trim().slice(0, 60) : null;
  try {
    const [cambios, { costos }] = await Promise.all([leerCambiosCarta(sql), leerCartaConCostos(sql)]);
    const ref = refNueva("tienda", [...costos.map((c) => c.ref), ...cambios.map((c) => c.ref)]);
    const receta: RecetaCarta = { tipo: "tienda", merma: 0, porciones: 1, lineas: [] };
    await sql`
      INSERT INTO carta_sistema (ref, nombre, nombre_carta, seccion, origen, categoria, precio, costo, receta, nuevo)
      VALUES (${ref}, ${nombre}, ${nombre}, ${seccion}, ${ORIGEN_DE.tienda}, ${seccion?.toUpperCase() ?? null}, ${precio}, NULL, ${JSON.stringify(receta)}::jsonb, true)`;
    revalidatePath("/grupo/recetas");
    revalidatePath("/grupo/productos");
    return { ok: true, ref };
  } catch (e) {
    console.error("[crearProductoCartaCafeteria] failed:", e);
    return { ok: false, error: "No se pudo crear el producto en la carta." };
  }
}

/** Quita un producto creado en el sistema (por ejemplo, uno que se creó por error). Los del Excel no. */
export async function quitarProductoNuevo(ref: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Solo dirección." };
  try {
    await sql`DELETE FROM carta_sistema WHERE ref = ${String(ref ?? "")} AND nuevo = true`;
    revalidatePath("/grupo/recetas");
    return { ok: true };
  } catch (e) {
    console.error("[quitarProductoNuevo] failed:", e);
    return { ok: false, error: "No se pudo quitar." };
  }
}

/** Todo lo que lleva el Excel de la carta (fase 3): se arma en el navegador (lib/carta-xlsx.ts). Solo dirección. */
export async function getDatosExcelCarta(): Promise<{ ok: true; carta: ProductoCarta[]; insumos: PrecioVigente[]; atelier: CostoPreparacion[] } | { ok: false; error: string }> {
  const carta = await getCarta();
  if (!carta.ok) return carta;
  try {
    const [{ vigentes }, catalogo] = await Promise.all([leerPreciosVigentes(sql), leerCatalogo(sql, 1)]);
    return { ok: true, carta: carta.productos, insumos: vigentes, atelier: catalogo.efectivo.map((i) => ({ ...i, detalle: undefined })) };
  } catch (e) {
    console.error("[getDatosExcelCarta] failed:", e);
    return { ok: false, error: "No se pudo armar el Excel." };
  }
}
