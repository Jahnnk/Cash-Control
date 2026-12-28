/**
 * Cotizador de grupos · LECTURAS Y ESCRITURAS. Precio y costo salen de la misma puerta que usan La carta y Recetas y
 * costos (leerCartaConCostos): aquí no hay otra fuente. `costo` = lo que le cuesta a la cafetería (su receta, o el
 * precio interno si lo hace Atelier).
 */

import type { NeonQueryFunction } from "@neondatabase/serverless";
import { leerCartaConCostos } from "@/lib/carta-sql";
import { claveInsumo, leerPreciosVigentes } from "@/lib/catalogo-costos-sql";
import { DIAS_PRECIO_VIEJO } from "@/lib/insumos-ficha";
import { leerTasas } from "@/lib/tasa-impuesto-sql";
import type { TasaImpuesto } from "@/lib/tasa-impuesto";
import { limpiarConfig, type ConfigCotizador } from "./config";
import { nombreCliente } from "./mensaje";
import { sumarDias } from "./reglas";
import type { FilaCotizacion, InsumoViejo } from "./vista";

export type Sql = NeonQueryFunction<false, false>;

export type ProductoCotizador = {
  ref: string; nombre: string; seccion: string; precio: number; costo: number | null; temporada: number[] | null;
  /** Insumos de su receta y desde cuándo vale su precio. */
  insumos: InsumoViejo[];
};

/** ¿Falta pegar el SQL? (la tabla no existe). */
export function faltaMigracion(e: unknown): boolean {
  const x = e as { code?: string; message?: string };
  return x?.code === "42P01" || /relation .* does not exist/i.test(x?.message ?? "");
}

/** Los productos con sección en la carta y precio. Los de exhibidor sin sección (panes, bolsas) no entran a un combo. */
export async function leerProductos(sql: Sql): Promise<ProductoCotizador[]> {
  const [{ costos }, { vigentes }] = await Promise.all([leerCartaConCostos(sql), leerPreciosVigentes(sql)]);
  const fechaDe = new Map(vigentes.map((v) => [claveInsumo(v.origen, v.sku), { nombre: v.nombre, fecha: v.fecha }]));
  return costos.filter((c) => c.seccion && c.precio && c.precio > 0).map((c) => {
    const origen = c.ref.startsWith("AT-") ? "Atelier" : "Cafetería";
    const insumos = (c.desglose ?? []).flatMap((d) => {
      const v = d.sku ? fechaDe.get(claveInsumo(origen, d.sku.split("·")[0])) : undefined;
      return v ? [v] : [];
    });
    return { ref: c.ref, nombre: nombreCliente(c.nombre, c.nombreCarta), seccion: c.seccion!, precio: c.precio!, costo: c.costo > 0 ? c.costo : null, temporada: c.temporada ?? null, insumos };
  }).sort((a, b) => a.seccion.localeCompare(b.seccion, "es") || a.nombre.localeCompare(b.nombre, "es"));
}

/**
 * La misma lista, guardada un minuto en la memoria del servidor: mientras se arma un combo se recalcula varias veces y
 * leer la carta son ~10 consultas. Al GUARDAR se lee siempre de nuevo.
 */
let guardada: { el: number; lista: ProductoCotizador[] } | null = null;
export async function productosParaCalcular(sql: Sql): Promise<ProductoCotizador[]> {
  if (guardada && Date.now() - guardada.el < 60_000) return guardada.lista;
  const lista = await leerProductos(sql);
  if (lista.length > 0) guardada = { el: Date.now(), lista };
  return lista;
}

export function insumosViejos(productos: ProductoCotizador[], hoy: string): InsumoViejo[] {
  const limite = sumarDias(hoy, -DIAS_PRECIO_VIEJO);
  const m = new Map<string, InsumoViejo>();
  for (const p of productos) for (const i of p.insumos) if (i.fecha < limite) m.set(i.nombre, i);
  return [...m.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export async function leerAjustes(sql: Sql): Promise<{ config: ConfigCotizador; tasas: TasaImpuesto[] }> {
  const [c, tasas] = await Promise.all([sql`SELECT valor FROM cotizador_config WHERE id = 1` as unknown as Promise<{ valor: Partial<ConfigCotizador> }[]>, leerTasas(sql)]);
  return { config: limpiarConfig(c[0]?.valor), tasas };
}

type FilaSql = Omit<FilaCotizacion, "interno"> & { interno: FilaCotizacion["interno"] };

export async function leerCotizacion(sql: Sql, id: string, sedes: number[]): Promise<FilaCotizacion | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const r = (await sql`
    SELECT id::text, numero, business_id AS "businessId", cliente, contacto, fecha_evento::text AS "fechaEvento", hora, personas, partes,
           regular_min::float AS "regularMin", regular_max::float AS "regularMax", descuento_max::float AS "descuentoMax", descuento_texto AS "descuentoTexto",
           sugerido::float AS sugerido, minimo::float AS minimo, precio::float AS precio, total::float AS total, tasa::float AS tasa, avisos, interno,
           estado, aprobacion, solicitud_nota AS "solicitudNota", respuesta_nota AS "respuestaNota",
           emitida_el::text AS "emitidaEl", valida_hasta::text AS "validaHasta", condiciones, elecciones, version, creado_por AS "creadoPor"
    FROM cotizaciones WHERE id = ${id}::uuid AND business_id = ANY(${sedes}::int[]) AND interno->'_eliminada' IS NULL`) as FilaSql[];
  return r[0] ?? null;
}

/** La fila de la lista: sin combo y sin costos (ni siquiera se leen). */
export type ResumenFila = {
  id: string; numero: string; businessId: number; cliente: string; fechaEvento: string; personas: number; precio: number; total: number;
  estado: FilaCotizacion["estado"]; aprobacion: FilaCotizacion["aprobacion"]; validaHasta: string;
  /** Nombre del colaborador, si lleva el beneficio. */
  colaborador: string | null;
};

export async function listarCotizaciones(sql: Sql, sedes: number[]): Promise<ResumenFila[]> {
  return (await sql`
    SELECT id::text, numero, business_id AS "businessId", cliente, fecha_evento::text AS "fechaEvento", personas,
           precio::float AS precio, total::float AS total, estado, aprobacion, valida_hasta::text AS "validaHasta",
           interno->'colaborador'->>'nombre' AS colaborador
    FROM cotizaciones WHERE business_id = ANY(${sedes}::int[]) AND interno->'_eliminada' IS NULL
    ORDER BY (estado = 'por_aprobar') DESC, creado_en DESC LIMIT 200`) as ResumenFila[];
}

export type DatosGuardar = Omit<FilaCotizacion, "id" | "numero" | "aprobacion" | "respuestaNota" | "elecciones" | "version" | "creadoPor"> & { aprobada: boolean; firma: string };

/** Crea con el siguiente número de la sede y el año. Número y cotización van en UNA sentencia: no se repiten ni se saltan. */
export async function crearCotizacion(sql: Sql, d: DatosGuardar, prefijo: string): Promise<string> {
  const anio = Number(d.emitidaEl.slice(0, 4));
  const r = (await sql`
    WITH n AS (
      INSERT INTO cotizaciones_numeracion (business_id, anio, ultimo) VALUES (${d.businessId}, ${anio}, 1)
      ON CONFLICT (business_id, anio) DO UPDATE SET ultimo = cotizaciones_numeracion.ultimo + 1
      RETURNING ultimo
    )
    INSERT INTO cotizaciones (numero, business_id, cliente, contacto, fecha_evento, hora, personas, partes, regular_min, regular_max, descuento_max,
      descuento_texto, sugerido, minimo, precio, total, tasa, avisos, interno, estado, aprobacion, solicitud_nota, aprobacion_por, aprobacion_en,
      emitida_el, valida_hasta, condiciones, creado_por, actualizado_por)
    SELECT ${`COT-${prefijo}-${anio}-`}::text || lpad(n.ultimo::text, greatest(3, length(n.ultimo::text)), '0'),
      ${d.businessId}::int, ${d.cliente}::text, ${d.contacto}::text, ${d.fechaEvento}::date, ${d.hora}::text, ${d.personas}::int, ${JSON.stringify(d.partes)}::jsonb,
      ${d.regularMin}::numeric, ${d.regularMax}::numeric, ${d.descuentoMax}::numeric, ${d.descuentoTexto}::text, ${d.sugerido}::numeric, ${d.minimo}::numeric,
      ${d.precio}::numeric, ${d.total}::numeric, ${d.tasa}::numeric, ${JSON.stringify(d.avisos)}::jsonb, ${JSON.stringify(d.interno)}::jsonb,
      ${d.estado}::text, ${d.aprobada ? "aprobada" : null}::text, ${d.solicitudNota}::text, ${d.aprobada ? d.firma : null}::text, ${d.aprobada ? new Date().toISOString() : null}::timestamptz,
      ${d.emitidaEl}::date, ${d.validaHasta}::date, ${JSON.stringify(d.condiciones)}::jsonb, ${d.firma}::text, ${d.firma}::text
    FROM n RETURNING id::text`) as { id: string }[];
  return r[0].id;
}

/**
 * «Eliminar» no borra la fila: la marca con quién y cuándo dentro de `interno`, y toda lectura la salta. Para recuperarla:
 * UPDATE cotizaciones SET interno = interno - '_eliminada' WHERE numero = '…'. false = alguien la cambió.
 */
export async function eliminarFila(sql: Sql, id: string, version: number, firma: string): Promise<boolean> {
  const marca = JSON.stringify({ _eliminada: { por: firma, en: new Date().toISOString() } });
  const r = (await sql`UPDATE cotizaciones SET interno = interno || ${marca}::jsonb, version = version + 1, actualizado_por = ${firma}, actualizado_en = now()
    WHERE id = ${id}::uuid AND version = ${version} AND interno->'_eliminada' IS NULL RETURNING id`) as unknown[];
  return r.length === 1;
}

/** Vuelve a guardar un borrador o una por aprobar. Lo aprobado antes se pierde: valía para lo que Jahnn vio. false = alguien la cambió. */
export async function actualizarCotizacion(sql: Sql, id: string, version: number, sedes: number[], d: DatosGuardar): Promise<boolean> {
  const r = (await sql`
    UPDATE cotizaciones SET cliente = ${d.cliente}, contacto = ${d.contacto}, fecha_evento = ${d.fechaEvento}::date, hora = ${d.hora}, personas = ${d.personas},
      partes = ${JSON.stringify(d.partes)}::jsonb, regular_min = ${d.regularMin}, regular_max = ${d.regularMax}, descuento_max = ${d.descuentoMax},
      descuento_texto = ${d.descuentoTexto}, sugerido = ${d.sugerido}, minimo = ${d.minimo}::numeric, precio = ${d.precio}, total = ${d.total}, tasa = ${d.tasa},
      avisos = ${JSON.stringify(d.avisos)}::jsonb, interno = ${JSON.stringify(d.interno)}::jsonb, estado = ${d.estado},
      aprobacion = ${d.aprobada ? "aprobada" : null}::text, solicitud_nota = ${d.solicitudNota}::text, respuesta_nota = NULL,
      aprobacion_por = ${d.aprobada ? d.firma : null}::text, aprobacion_en = ${d.aprobada ? new Date().toISOString() : null}::timestamptz,
      emitida_el = ${d.emitidaEl}::date, valida_hasta = ${d.validaHasta}::date, condiciones = ${JSON.stringify(d.condiciones)}::jsonb,
      version = version + 1, actualizado_por = ${d.firma}, actualizado_en = now()
    WHERE id = ${id}::uuid AND version = ${version} AND business_id = ${d.businessId} AND business_id = ANY(${sedes}::int[]) AND estado IN ('borrador', 'por_aprobar')
    RETURNING id`) as { id: string }[];
  return r.length === 1;
}
