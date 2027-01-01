"use server";

/**
 * Ficha única de producto (fase 1 de «unificar pricing e ingeniería de menú», 25-nov-2026): la misma ventana se
 * abre desde Recetas y costos, Productos (matriz de la carta) y Dirección → Precios. Junta lo que ya vive en un
 * solo lugar cada uno: la receta y su costo (lista de costos de Atelier o receta de la cafetería), los precios de
 * venta (carta de las cafeterías + precios_b2b) y, aparte (getMenuDeProducto en productos-panorama), su lugar en
 * la matriz de la carta. Desde la fase 2 los precios de venta se cambian en la ruta; desde la fase 3 también la
 * sección y «volver a lo del Excel» (antes solo en «Cambiar» de la Carta de las cafeterías).
 */

import { neon } from "@neondatabase/serverless";
import { getSessionRole, puedeLeerDireccion } from "@/lib/session-access";
import { leerCatalogo } from "@/lib/catalogo-costos-sql";
import { viajesDesdeCatalogos, type ViajeProducto } from "@/lib/productos/viaje-producto";
import { leerCambiosCarta, leerCartaConCostos, leerCatalogoCafeteria } from "@/lib/carta-sql";
import { costoIngrediente, refDeReceta } from "@/lib/recetas";
import type { CostoPreparacion, FichaTecnica } from "@/lib/costos-preparaciones";
import { enlazarCosto, type CostoCarta } from "@/lib/productos/costos-carta";
import { leerPreciosB2BByte } from "@/lib/productos/precio-b2b-byte-sql";
import type { PrecioB2BByte } from "@/lib/productos/precio-b2b-byte";

const sql = neon(process.env.DATABASE_URL!);
const ATELIER = 1;

export type LineaFicha = { nombre: string; cantidad: number | null; unidad: string | null; costo: number | null; tipo: "insumo" | "preparacion" | "producto" | null };

export type DatosFicha = {
  nombre: string;
  /** Como se lee en la carta («Fresa» dentro de «Jugos»); null = no está en la carta. */
  nombreCarta: string | null;
  /** Atelier = lo produce Atelier (va por precio interno a las cafeterías y a B2B); Cafetería = se prepara en tienda. */
  origen: "Atelier" | "Cafetería";
  seccion: string | null;
  /** «Dónde se vende» (10-dic-2026): true = solo mostrador (fuera de la carta impresa). */
  soloMostrador: boolean;
  /** No está en la carta de mesa solo porque le falta la sección (nadie lo marcó «Solo mostrador»). */
  faltaSeccion: boolean;
  /** De temporada (11-dic-2026): meses 1–12; null = todo el año. */
  temporada: number[] | null;
  /** Ref en la carta de las cafeterías (null = no está en la carta). */
  cartaRef: string | null;
  /** Ref de la receta (para «Editar receta»): en la lista de costos de Atelier, o REC:<id> de las cafeterías. */
  recetaRef: string | null;
  /** De quién es la receta que abre «Editar receta» (10-dic-2026: la ficha abre el mismo editor de Recetas y costos). */
  recetaSede: "atelier" | "cafeterias" | null;
  /** Costo por unidad: en Atelier, sus insumos; en la cafetería, su receta. null = sin costo. */
  costo: number | null;
  /** b2b = el que cobra Byte si se vende ahí (b2bByte); si no, el guardado en el sistema. */
  precios: { interno: number | null; carta: number | null; b2b: number | null };
  /** El precio B2B real de Byte (fase 4): manda sobre el guardado. null = no se vende B2B en Byte (o no se enlazó). */
  b2bByte: PrecioB2BByte | null;
  /** Dónde se guarda su precio B2B (la receta del Excel si la del sistema la reemplaza). null = no aplica. */
  b2bRef: string | null;
  /** Hasta dónde llega la venta, si se eligió (29-nov-2026). null = sin elegir: la ruta lo adivina. */
  alcance: { publico: boolean; b2b: boolean } | null;
  /** Dirección puede cambiar los precios desde la ruta (fase 2); la llave de solo lectura, no. */
  puedeEditar: boolean;
  rendimiento: number | null;
  merma: number;
  ingredientes: LineaFicha[];
  /** Pasos y textos de la preparación (29-dic-2026); null = sin escribir. */
  preparacion: FichaTecnica | null;
  /** Por qué la receta no se ve (ej. el Excel no la trae). */
  sinReceta: string | null;
  /** Las secciones de la carta (para elegir una). */
  secciones: string[];
  /** Lo que dice el Excel de este producto; null = no viene del Excel (creado en el sistema o fuera de la carta). */
  excel: { nombre: string; precio: number | null; costo: number; seccion: string | null } | null;
  /** Tiene algo cambiado en el sistema sobre lo del Excel (nombre, precio, precio interno o sección). */
  cambiadoAqui: boolean;
  /** Entera o por porciones (11-dic-2026): el viaje del producto si Atelier se lo vende a la cafetería. */
  viaje: ViajeProducto | null;
};

/** Uno de los tres: ref de la carta, ref de la receta, o el nombre con que lo vende Byte (matriz y Precios). */
type Pedido = { cartaRef?: string | null; recetaRef?: string | null; nombreByte?: string | null };

/** La receta de Atelier que corresponde a una ref (la del Excel o la versión hecha en el sistema). */
function recetaPorRef(efectivo: CostoPreparacion[], ref: string): CostoPreparacion | null {
  return efectivo.find((i) => i.ref === ref && i.tipo !== "insumo") ?? efectivo.find((i) => i.reemplaza === ref && i.tipo !== "insumo") ?? null;
}

export async function getFichaProducto(pedido: Pedido): Promise<{ ok: true; ficha: DatosFicha } | { ok: false; error: string }> {
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  if (!pedido?.cartaRef && !pedido?.recetaRef && !pedido?.nombreByte) return { ok: false, error: "Falta el producto." };
  try {
    const [catalogo, { costos, vinculos }, cambios, b2b, excelCarta, alcances, cafe, internos] = await Promise.all([
      leerCatalogo(sql, ATELIER),
      leerCartaConCostos(sql),
      leerCambiosCarta(sql),
      (sql`SELECT ref, precio::float AS precio FROM precios_b2b` as unknown as Promise<{ ref: string; precio: number }[]>).catch(() => []),
      (sql`SELECT ref, COALESCE(nombre_carta, nombre) AS nombre, precio::float AS precio, costo::float AS costo, seccion FROM costos_carta` as unknown as Promise<{ ref: string; nombre: string; precio: number | null; costo: number; seccion: string | null }[]>).catch(() => []),
      (sql`SELECT ref, publico, b2b FROM alcance_venta` as unknown as Promise<{ ref: string; publico: boolean; b2b: boolean }[]>).catch(() => []),
      leerCatalogoCafeteria(sql).catch(() => null),
      // Precio interno de lo de Atelier que no está en la carta (galletas de cortesía, frosting en manga): 17-dic-2026.
      (sql`SELECT ref, precio::float AS precio FROM precios_internos` as unknown as Promise<{ ref: string; precio: number }[]>).catch(() => []),
    ]);
    const efectivo = catalogo.efectivo;
    const b2bByte = await leerPreciosB2BByte(sql, efectivo).catch(() => new Map<string, PrecioB2BByte>());
    const porRef = new Map<string, CostoPreparacion>();
    for (const i of efectivo) { porRef.set(i.ref, i); if (i.reemplaza) porRef.set(i.reemplaza, i); }
    // Producto nuevo de la carta → su receta de Atelier (AT-S001 → REC:5).
    const recetaDeCarta = new Map<string, string>();
    for (const c of cambios) if (c.nuevo && c.receta?.tipo === "atelier" && c.receta.recetaRef) recetaDeCarta.set(c.ref, c.receta.recetaRef);

    // 1) Quién es: carta y receta, partiendo de lo que se tenga.
    let carta: CostoCarta | null = pedido.cartaRef ? costos.find((c) => c.ref === pedido.cartaRef) ?? null
      // Desde Byte: el mismo enlace que usa la matriz para ponerle costo (vínculo a mano o por nombre).
      : pedido.nombreByte ? enlazarCosto(pedido.nombreByte, costos, vinculos)?.item ?? null : null;
    if (pedido.nombreByte && !carta && !pedido.recetaRef) return { ok: false, error: `«${pedido.nombreByte}» no está enlazado a la carta: conéctalo en Productos para ver su receta y precios.` };
    let receta: CostoPreparacion | null = null;
    if (pedido.recetaRef) receta = recetaPorRef(efectivo, pedido.recetaRef);
    else if (carta) {
      const r = recetaDeCarta.get(carta.ref) ?? (carta.ref.startsWith("AT-") ? carta.ref : null);
      receta = r ? recetaPorRef(efectivo, r) : null;
    }
    if (!carta && receta) {
      const refs = new Set([receta.ref, receta.reemplaza].filter(Boolean) as string[]);
      carta = costos.find((c) => { const r = recetaDeCarta.get(c.ref); return r ? refs.has(r) : refs.has(c.ref); }) ?? null;
    }
    if (!carta && !receta) return { ok: false, error: "No encontré ese producto." };

    // 2) Atelier o cafetería: lo de Atelier tiene receta en la lista de costos o ref AT-.
    const deAtelier = !!receta || !!carta?.ref.startsWith("AT-");
    const b2bDe = (refs: (string | null | undefined)[]) => {
      for (const r of refs) { const p = b2b.find((x) => x.ref === r)?.precio; if (p && p > 0) return p; }
      return null;
    };
    // También lo del exhibidor (fuera de la carta digital): se vende al público con su precio (26-nov-2026).
    const enCarta = !!carta;
    const deByte = deAtelier && receta ? b2bByte.get(receta.ref) ?? (receta.reemplaza ? b2bByte.get(receta.reemplaza) : undefined) ?? null : null;
    const precios = {
      interno: deAtelier && enCarta && carta!.costo > 0 ? carta!.costo
        : deAtelier && receta ? internos.find((x) => x.ref === (receta.reemplaza ?? receta.ref) || x.ref === receta.ref)?.precio ?? null : null,
      carta: enCarta && carta!.precio && carta!.precio > 0 ? carta!.precio : null,
      b2b: deByte ? deByte.precio : deAtelier ? b2bDe([receta?.ref, receta?.reemplaza, carta?.ref]) : null,
    };

    // 3) La receta, con el costo de cada línea.
    let ingredientes: LineaFicha[] = [];
    let sinReceta: string | null = null;
    // Lo que se prepara en la cafetería: su receta de «Recetas de las cafeterías» (la misma que costea la carta).
    const recetaCafe = !deAtelier && carta && cafe ? cafe.recetas.find((r) => r.reemplaza === carta!.ref) ?? null : null;
    const itemCafe = recetaCafe && cafe ? cafe.efectivo.find((i) => i.ref === refDeReceta(recetaCafe.id)) ?? null : null;
    if (recetaCafe && cafe) {
      const porRefCafe = new Map<string, CostoPreparacion>();
      for (const i of cafe.efectivo) { porRefCafe.set(i.ref, i); if (i.reemplaza) porRefCafe.set(i.reemplaza, i); }
      ingredientes = recetaCafe.detalle.ingredientes.map((g) => {
        const item = g.ref ? porRefCafe.get(g.ref) ?? null : null;
        return { nombre: item?.nombre ?? g.nombre, cantidad: g.cantidad, unidad: g.unidad, costo: item ? costoIngrediente(item, g.cantidad, g.unidad) : null, tipo: item?.tipo ?? null };
      });
      if (ingredientes.length === 0) sinReceta = "Su receta todavía no tiene ingredientes.";
    } else if (receta) {
      const d = receta.detalle;
      if (d && d.ingredientes.length > 0) {
        ingredientes = d.ingredientes.map((g) => {
          const item = g.ref ? porRef.get(g.ref) ?? null : null;
          return { nombre: item?.nombre ?? g.nombre, cantidad: g.cantidad, unidad: g.unidad, costo: item ? costoIngrediente(item, g.cantidad, g.unidad) : null, tipo: item?.tipo ?? null };
        });
      } else sinReceta = "El Excel no trae su receta: solo su costo.";
    } else if (carta?.desglose && carta.desglose.length > 0) {
      // Cafetería: lo que aporta cada insumo a una unidad (sin cantidades: así lo trae el Excel).
      ingredientes = carta.desglose.map((a) => ({ nombre: a.nombre, cantidad: null, unidad: null, costo: a.costo, tipo: "insumo" as const }));
    } else sinReceta = deAtelier ? "Todavía no tiene receta en el sistema." : "El Excel no trae el detalle de su receta.";

    const costo = receta ? (receta.costo > 0 ? receta.costo : null) : itemCafe && itemCafe.costo > 0 ? itemCafe.costo : carta ? (carta.costoInsumos ?? (carta.costo > 0 ? carta.costo : null)) : null;
    const cambio = carta ? cambios.find((c) => c.ref === carta!.ref) : undefined;
    const ex = carta && !cambio?.nuevo ? excelCarta.find((e) => e.ref === carta!.ref) ?? null : null;
    const b2bRef = deAtelier ? (receta ? receta.reemplaza ?? receta.ref : carta?.ref ?? null) : null;
    const alc = b2bRef ? alcances.find((a) => a.ref === b2bRef) : undefined;
    return {
      ok: true,
      ficha: {
        viaje: (() => {
          // Con los mismos datos ya leídos: sin consulta extra.
          const buscar = new Set([carta?.ref, b2bRef].filter((x): x is string => !!x));
          if (!cafe || buscar.size === 0) return null;
          try {
            return viajesDesdeCatalogos(costos, cafe, efectivo).find((v) => buscar.has(v.atRef) || v.formatos.some((f) => buscar.has(f.ref))) ?? null;
          } catch {
            return null;
          }
        })(),
        // El nombre completo (la carta tiene uno corto por sección: «De Lomito» dentro de «Empanadas»).
        // Si lo renombró en la ficha, ese.
        nombre: (carta?.nombreEnlace !== undefined ? carta.nombreCarta : null) ?? receta?.nombre ?? carta?.nombre ?? "",
        nombreCarta: carta ? carta.nombreCarta ?? carta.nombre : null,
        origen: deAtelier ? "Atelier" : "Cafetería",
        seccion: carta?.seccion ?? null,
        soloMostrador: !!carta && (carta.enCarta === false || !carta.seccion),
        faltaSeccion: !!carta && !carta.seccion && carta.enCarta !== false,
        temporada: carta?.temporada ?? null,
        cartaRef: carta?.ref ?? null,
        b2bRef,
        alcance: alc ? { publico: alc.publico, b2b: alc.b2b } : null,
        puedeEditar: role?.kind === "full",
        recetaRef: receta?.ref ?? (recetaCafe ? refDeReceta(recetaCafe.id) : null),
        recetaSede: receta ? "atelier" : recetaCafe ? "cafeterias" : null,
        costo,
        precios,
        b2bByte: deByte,
        rendimiento: (recetaCafe ?? receta)?.detalle?.rendimiento ?? null,
        merma: (recetaCafe ?? receta)?.detalle?.merma ?? 0,
        ingredientes,
        preparacion: (recetaCafe ?? receta)?.detalle?.ficha ?? null,
        sinReceta,
        secciones: [...new Set(costos.map((c) => c.seccion).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b, "es")),
        excel: ex ? { nombre: ex.nombre, precio: ex.precio, costo: ex.costo, seccion: ex.seccion } : null,
        cambiadoAqui: !!cambio && !cambio.nuevo,
      },
    };
  } catch (e) {
    console.error("[getFichaProducto]", e);
    return { ok: false, error: "No se pudo armar la ficha del producto." };
  }
}
