/**
 * Cotizador B2B de Atelier · LECTURAS Y ESCRITURAS. El precio de lista es el mismo que muestra la ficha del producto:
 * manda el de Byte (lo que se cobra) y, si todavía no se vende ahí, el guardado en precios_b2b.
 */

import { leerCatalogo } from "@/lib/catalogo-costos-sql";
import { armarCartaAtelier, type PreciosAtelier } from "@/lib/productos/carta-atelier";
import { leerPreciosB2BByte } from "@/lib/productos/precio-b2b-byte-sql";
import type { Cargo } from "./cargos";
import { ATELIER, type FilaB2B, type LineaB2B, type ProductoB2B, type TipoB2B } from "./b2b";
import { nombreCliente } from "./mensaje";
import type { Sql } from "./sql";

export async function leerProductosB2B(sql: Sql): Promise<ProductoB2B[]> {
  const [catalogo, guardados, alcances, archivadas] = await Promise.all([
    leerCatalogo(sql, ATELIER.id),
    sql`SELECT ref, precio::float AS precio FROM precios_b2b` as unknown as Promise<{ ref: string; precio: number }[]>,
    sql`SELECT ref, b2b FROM alcance_venta` as unknown as Promise<{ ref: string; b2b: boolean }[]>,
    sql`SELECT ref FROM recetas_archivadas WHERE business_id = ${ATELIER.id}` as unknown as Promise<{ ref: string }[]>,
  ]);
  const precios: Record<string, PreciosAtelier> = {};
  for (const g of guardados) if (g.precio > 0) precios[g.ref] = { b2b: g.precio };
  for (const [ref, p] of await leerPreciosB2BByte(sql, catalogo.efectivo)) precios[ref] = { ...precios[ref], b2bByte: p };
  // Lo que Jahnn marcó como «no se vende a B2B» no se ofrece, aunque tenga precio.
  const fuera = new Set(alcances.filter((a) => !a.b2b).map((a) => a.ref));
  const reemplaza = new Map(catalogo.efectivo.map((i) => [i.ref, i.reemplaza]));
  return armarCartaAtelier(catalogo.efectivo, new Set(archivadas.map((a) => a.ref)), precios)
    .filter((p) => p.b2b && !fuera.has(p.ref) && !fuera.has(reemplaza.get(p.ref) ?? ""))
    .map((p) => ({ ref: p.ref, nombre: nombreCliente(p.nombre, null), categoria: p.categoria ?? "Otros", precio: p.b2b!.precio, costo: p.costo > 0 ? p.costo : null }));
}

/** Guardada un minuto mientras se arma la cotización. Al GUARDAR se lee de nuevo. */
let guardada: { el: number; lista: ProductoB2B[] } | null = null;
export async function productosB2B(sql: Sql): Promise<ProductoB2B[]> {
  if (guardada && Date.now() - guardada.el < 60_000) return guardada.lista;
  const lista = await leerProductosB2B(sql);
  if (lista.length > 0) guardada = { el: Date.now(), lista };
  return lista;
}

export async function leerB2B(sql: Sql, id: string): Promise<FilaB2B | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const r = (await sql`
    SELECT id::text, numero, tipo, cliente, ruc, contacto, entrega::text AS entrega, lugar, lineas, total::float AS total, tasa::float AS tasa, costos - '_cargos' AS costos, costos->'_cargos' AS cargos,
           estado, aprobacion, solicitud_nota AS "solicitudNota", respuesta_nota AS "respuestaNota",
           emitida_el::text AS "emitidaEl", valida_hasta::text AS "validaHasta", condiciones, version, creado_por AS "creadoPor"
    FROM cotizaciones_b2b WHERE id = ${id}::uuid AND costos->'_eliminada' IS NULL`) as FilaB2B[];
  return r[0] ?? null;
}

/** Igual que `eliminarFila` de las cafeterías: marca, no borra. Aquí la marca va en `costos`, el JSON interno de esta tabla. */
export async function eliminarFilaB2B(sql: Sql, id: string, version: number, firma: string): Promise<boolean> {
  const marca = JSON.stringify({ _eliminada: { por: firma, en: new Date().toISOString() } });
  const r = (await sql`UPDATE cotizaciones_b2b SET costos = costos || ${marca}::jsonb, version = version + 1, actualizado_por = ${firma}, actualizado_en = now()
    WHERE id = ${id}::uuid AND version = ${version} AND costos->'_eliminada' IS NULL RETURNING id`) as unknown[];
  return r.length === 1;
}

/** La lista de cotizaciones: los costos ni se leen. */
export type ResumenB2B = {
  id: string; numero: string; tipo: TipoB2B; cliente: string; entrega: string | null; total: number | null; productos: number;
  estado: FilaB2B["estado"]; aprobacion: FilaB2B["aprobacion"]; validaHasta: string;
};
export async function listarB2B(sql: Sql): Promise<ResumenB2B[]> {
  return (await sql`
    SELECT id::text, numero, tipo, cliente, entrega::text AS entrega, total::float AS total, jsonb_array_length(lineas) AS productos,
           estado, aprobacion, valida_hasta::text AS "validaHasta"
    FROM cotizaciones_b2b WHERE costos->'_eliminada' IS NULL ORDER BY (estado = 'por_aprobar') DESC, creado_en DESC LIMIT 200`) as ResumenB2B[];
}

export type DatosB2B = {
  tipo: TipoB2B; cliente: string; ruc: string | null; contacto: string | null; entrega: string | null; lugar: string | null;
  lineas: LineaB2B[]; total: number | null; tasa: number | null; costos: Record<string, number | null>; cargos: Cargo[];
  estado: "borrador" | "por_aprobar"; aprobada: boolean; solicitudNota: string | null;
  emitidaEl: string; validaHasta: string; condiciones: string[]; firma: string;
};

/** Los cargos viajan dentro de `costos`, el JSON interno de esta tabla (sin columna nueva); `leerB2B` los separa. */
const jsonCostos = (d: DatosB2B) => JSON.stringify(d.cargos.length ? { ...d.costos, _cargos: d.cargos } : d.costos);

/** Mismo correlativo por año que las de grupos (cotizaciones_numeracion), en UNA sentencia: no se repite ni se salta. */
export async function crearB2B(sql: Sql, d: DatosB2B): Promise<string> {
  const anio = Number(d.emitidaEl.slice(0, 4));
  const r = (await sql`
    WITH n AS (
      INSERT INTO cotizaciones_numeracion (business_id, anio, ultimo) VALUES (${ATELIER.id}, ${anio}, 1)
      ON CONFLICT (business_id, anio) DO UPDATE SET ultimo = cotizaciones_numeracion.ultimo + 1
      RETURNING ultimo
    )
    INSERT INTO cotizaciones_b2b (numero, tipo, cliente, ruc, contacto, entrega, lugar, lineas, total, tasa, costos, estado, aprobacion, solicitud_nota,
      aprobacion_por, aprobacion_en, emitida_el, valida_hasta, condiciones, creado_por, actualizado_por)
    SELECT ${`COT-${ATELIER.prefijo}-${anio}-`}::text || lpad(n.ultimo::text, greatest(3, length(n.ultimo::text)), '0'),
      ${d.tipo}::text, ${d.cliente}::text, ${d.ruc}::text, ${d.contacto}::text, ${d.entrega}::date, ${d.lugar}::text, ${JSON.stringify(d.lineas)}::jsonb,
      ${d.total}::numeric, ${d.tasa}::numeric, ${jsonCostos(d)}::jsonb, ${d.estado}::text, ${d.aprobada ? "aprobada" : null}::text, ${d.solicitudNota}::text,
      ${d.aprobada ? d.firma : null}::text, ${d.aprobada ? new Date().toISOString() : null}::timestamptz,
      ${d.emitidaEl}::date, ${d.validaHasta}::date, ${JSON.stringify(d.condiciones)}::jsonb, ${d.firma}::text, ${d.firma}::text
    FROM n RETURNING id::text`) as { id: string }[];
  return r[0].id;
}

/** Vuelve a guardar un borrador o una por aprobar. La aprobación anterior se pierde: valía para lo que Jahnn vio. */
export async function actualizarB2B(sql: Sql, id: string, version: number, d: DatosB2B): Promise<boolean> {
  const r = (await sql`
    UPDATE cotizaciones_b2b SET tipo = ${d.tipo}, cliente = ${d.cliente}, ruc = ${d.ruc}::text, contacto = ${d.contacto}::text, entrega = ${d.entrega}::date, lugar = ${d.lugar}::text,
      lineas = ${JSON.stringify(d.lineas)}::jsonb, total = ${d.total}::numeric, tasa = ${d.tasa}::numeric, costos = ${jsonCostos(d)}::jsonb, estado = ${d.estado},
      aprobacion = ${d.aprobada ? "aprobada" : null}::text, solicitud_nota = ${d.solicitudNota}::text, respuesta_nota = NULL,
      aprobacion_por = ${d.aprobada ? d.firma : null}::text, aprobacion_en = ${d.aprobada ? new Date().toISOString() : null}::timestamptz,
      emitida_el = ${d.emitidaEl}::date, valida_hasta = ${d.validaHasta}::date, condiciones = ${JSON.stringify(d.condiciones)}::jsonb,
      version = version + 1, actualizado_por = ${d.firma}, actualizado_en = now()
    WHERE id = ${id}::uuid AND version = ${version} AND estado IN ('borrador', 'por_aprobar') RETURNING id`) as unknown[];
  return r.length === 1;
}
