"use server";

/**
 * Cotizador B2B de Atelier · Actions (28-dic-2026). Entran el administrador de Atelier (sin costos) y la dirección.
 * El precio de lista, el total y si hace falta aprobación se calculan SIEMPRE aquí. Solo Jahnn aprueba bajar de la lista.
 */

import { neon } from "@neondatabase/serverless";
import { getSessionRole } from "@/lib/session-access";
import { getToday } from "@/lib/utils";
import { tasaEn } from "@/lib/tasa-impuesto";
import {
  accesoB2B, armarLineas, bajoLista, motivoNoExportableB2B, totalB2B, validarB2B, vistaB2B, type EntradaB2B, type TipoB2B, type VistaB2B,
} from "@/lib/cotizador/b2b";
import { leerCargos, sumarSoles, totalCargos } from "@/lib/cotizador/cargos";
import { eliminarFilaB2B, actualizarB2B, crearB2B, leerB2B, leerProductosB2B, listarB2B, productosB2B, type DatosB2B } from "@/lib/cotizador/b2b-sql";
import { NO_ELIMINA, puedeEliminar, estadoEfectivo, sumarDias, validaHasta, type Estado } from "@/lib/cotizador/reglas";
import { faltaMigracion, leerAjustes } from "@/lib/cotizador/sql";

const sql = neon(process.env.DATABASE_URL!);

type Falla = { ok: false; error: string };
type Una = { ok: true; cotizacion: VistaB2B } | Falla;
const SIN_ACCESO: Falla = { ok: false, error: "Sin acceso al cotizador de Atelier." };
const NO_EXISTE: Falla = { ok: false, error: "No encuentro esa cotización." };
const CAMBIO: Falla = { ok: false, error: "Alguien cambió esta cotización mientras la veías. Vuelve a abrirla." };

function falla(e: unknown, donde: string, texto: string): Falla {
  if (faltaMigracion(e)) return { ok: false, error: "El cotizador de Atelier todavía no está activado: falta pegar el SQL en Neon." };
  console.error(`[cotizador-b2b:${donde}]`, e);
  return { ok: false, error: texto };
}

const acceso = async () => accesoB2B(await getSessionRole());

export type FilaListaB2B = { id: string; numero: string; tipo: TipoB2B; cliente: string; entrega: string | null; total: number | null; productos: number; estado: Estado; noAprobada: boolean };

export async function listarCotizacionesB2B(): Promise<{ ok: true; filas: FilaListaB2B[]; decide: boolean; firma: string } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const hoy = getToday();
    const filas = (await listarB2B(sql)).map((f): FilaListaB2B => ({
      id: f.id, numero: f.numero, tipo: f.tipo, cliente: f.cliente, entrega: f.entrega, total: f.total, productos: f.productos,
      estado: estadoEfectivo(f, hoy), noAprobada: f.estado === "borrador" && f.aprobacion === "no_aprobada",
    }));
    return { ok: true, filas, decide: a.decide, firma: a.firma };
  } catch (e) {
    return falla(e, "listar", "No pude leer las cotizaciones. Reintenta.");
  }
}

export type ProductoListaB2B = { ref: string; nombre: string; categoria: string; precio: number; costo?: number | null };

/** Los productos con su precio de lista. El costo solo va si la sesión puede verlo. */
export async function getProductosB2B(): Promise<{ ok: true; productos: ProductoListaB2B[] } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const ps = await productosB2B(sql);
    if (ps.length === 0) return { ok: false, error: "No pude leer los precios B2B. Reintenta en un momento." };
    return { ok: true, productos: ps.map((p) => ({ ref: p.ref, nombre: p.nombre, categoria: p.categoria, precio: p.precio, ...(a.verCostos ? { costo: p.costo } : {}) })) };
  } catch (e) {
    return falla(e, "productos", "No pude abrir el formulario. Reintenta.");
  }
}

/** Crea o vuelve a guardar. Bajo la lista: Jahnn la guarda aprobada; los demás, solo pidiendo aprobación. */
export async function guardarCotizacionB2B(e: EntradaB2B & { cargos?: unknown; id?: string | null; version?: number; pedirAprobacion?: boolean; nota?: string | null }): Promise<Una> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  const hoy = getToday();
  const mal = validarB2B(e, hoy);
  if (mal) return { ok: false, error: mal };
  // Una lista de precios no tiene total: ahí no hay cargos.
  const cg = leerCargos(e.tipo === "pedido" ? e.cargos : null, false);
  if (!cg.ok) return cg;
  try {
    const [productos, { config, tasas }] = await Promise.all([leerProductosB2B(sql), leerAjustes(sql)]);
    const x = armarLineas(e, productos);
    if (!x.ok) return x;
    const pedido = e.tipo === "pedido";
    const tasa = pedido ? tasaEn(tasas, e.entrega!) : null;
    if (pedido && tasa === null) return { ok: false, error: "No hay una tasa de impuesto cargada para esa fecha." };
    const bajo = bajoLista(x.lineas);
    if (bajo.length > 0 && !a.decide && !e.pedirAprobacion) return { ok: false, error: `«${bajo[0].nombre}» está por debajo de su precio de lista (S/ ${bajo[0].lista.toFixed(2)}). Usa «Pedir aprobación».` };
    const pedir = bajo.length > 0 && !a.decide;
    const texto = (t: string | null) => (t ?? "").trim() || null;
    const d: DatosB2B = {
      tipo: e.tipo, cliente: e.cliente.trim(), ruc: texto(e.ruc), contacto: texto(e.contacto), entrega: pedido ? e.entrega : null, lugar: texto(e.lugar),
      lineas: x.lineas, total: pedido ? sumarSoles(totalB2B(x.lineas), totalCargos(cg.cargos, 1)) : null, tasa, costos: x.costos, cargos: cg.cargos,
      estado: pedir ? "por_aprobar" : "borrador", aprobada: bajo.length > 0 && a.decide, solicitudNota: pedir ? (e.nota ?? "").trim().slice(0, 300) || null : null,
      emitidaEl: hoy, validaHasta: pedido ? validaHasta(hoy, config.b2b.vigenciaDias, e.entrega!) : sumarDias(hoy, config.b2b.vigenciaDias),
      condiciones: [config.b2b.pago, config.b2b.entrega, config.b2b.condiciones].filter(Boolean), firma: a.firma,
    };
    let id = e.id ?? null;
    if (id) {
      const antes = await leerB2B(sql, id);
      if (!antes) return NO_EXISTE;
      if (antes.estado !== "borrador" && antes.estado !== "por_aprobar") return { ok: false, error: "Ya se envió: no se puede cambiar. Duplícala para hacer otra." };
      if (!(await actualizarB2B(sql, id, Number(e.version) || 0, d))) return CAMBIO;
    } else {
      id = await crearB2B(sql, d);
    }
    return getCotizacionB2B(id);
  } catch (err) {
    return falla(err, "guardar", "No pude guardar la cotización. Reintenta.");
  }
}

export async function getCotizacionB2B(id: string): Promise<Una> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const f = await leerB2B(sql, String(id));
    return f ? { ok: true, cotizacion: vistaB2B(f, getToday(), a.verCostos) } : NO_EXISTE;
  } catch (e) {
    return falla(e, "leer", "No pude abrir la cotización. Reintenta.");
  }
}

const PASOS = {
  enviar: { de: ["borrador"], a: "enviada" }, aceptar: { de: ["enviada"], a: "aceptada" },
  rechazar: { de: ["enviada"], a: "rechazada" }, deshacer: { de: ["aceptada", "rechazada"], a: "enviada" },
} as const;
export type AccionB2B = keyof typeof PASOS;

/** El UPDATE exige la versión y el estado de partida: dos clics a la vez no se pisan. */
export async function cambiarEstadoB2B(id: string, version: number, accion: AccionB2B): Promise<Una> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const hoy = getToday();
    const f = await leerB2B(sql, String(id));
    if (!f) return NO_EXISTE;
    const paso = Object.hasOwn(PASOS, accion) ? PASOS[accion] : null;
    if (!paso || !(paso.de as readonly string[]).includes(f.estado)) return { ok: false, error: "Esa cotización ya cambió de estado. Vuelve a abrirla." };
    if (accion === "enviar") {
      const no = motivoNoExportableB2B(f, hoy);
      if (no) return { ok: false, error: no };
    }
    if (accion === "aceptar" && estadoEfectivo(f, hoy) === "vencida") return { ok: false, error: "Ya venció. Duplícala para cotizar con los precios de hoy." };
    const r = (await sql`UPDATE cotizaciones_b2b SET estado = ${paso.a}, version = version + 1, actualizado_por = ${a.firma}, actualizado_en = now()
      WHERE id = ${f.id}::uuid AND version = ${Number(version) || 0} AND estado = ${f.estado} RETURNING id`) as unknown[];
    return r.length === 0 ? CAMBIO : getCotizacionB2B(f.id);
  } catch (e) {
    return falla(e, "estado", "No pude cambiar el estado. Reintenta.");
  }
}

/** Sale de la lista, pero la fila queda guardada (ver `eliminarFilaB2B`). La versión evita eliminar algo distinto de lo que se vio. */
export async function eliminarCotizacionB2B(id: string, version: number): Promise<{ ok: true } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const f = await leerB2B(sql, String(id));
    if (!f) return NO_EXISTE;
    if (!puedeEliminar(f, a)) return { ok: false, error: NO_ELIMINA };
    return (await eliminarFilaB2B(sql, f.id, Number(version) || 0, a.firma)) ? { ok: true } : CAMBIO;
  } catch (e) {
    return falla(e, "eliminar", "No pude eliminarla. Reintenta.");
  }
}

/** Solo Jahnn. La versión ata la aprobación a los precios que él vio en pantalla. */
export async function resolverAprobacionB2B(id: string, version: number, aprobar: boolean, nota: string | null): Promise<Una> {
  const a = await acceso();
  if (!a?.decide) return { ok: false, error: "Solo Jahnn aprueba precios por debajo de la lista." };
  try {
    if (!(await leerB2B(sql, String(id)))) return NO_EXISTE;
    const r = (await sql`UPDATE cotizaciones_b2b SET estado = 'borrador', aprobacion = ${aprobar === true ? "aprobada" : "no_aprobada"}, respuesta_nota = ${(nota ?? "").trim().slice(0, 300) || null}::text,
      aprobacion_por = ${a.firma}, aprobacion_en = now(), version = version + 1, actualizado_por = ${a.firma}, actualizado_en = now()
      WHERE id = ${id}::uuid AND version = ${Number(version) || 0} AND estado = 'por_aprobar' RETURNING id`) as unknown[];
    return r.length === 0 ? CAMBIO : getCotizacionB2B(id);
  } catch (e) {
    return falla(e, "aprobar", "No pude guardar tu respuesta. Reintenta.");
  }
}
