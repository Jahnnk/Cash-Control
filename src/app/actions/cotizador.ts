"use server";

/**
 * Cotizador de grupos · Actions (27-dic-2026). Cada una resuelve la sesión y pregunta a `accesoCotizador`:
 *   · Administradora de Fonavi o Centro: solo su sede; nunca recibe costos ni ganancia (lib/cotizador/vista.ts).
 *   · Dirección: las dos sedes, con costos.
 *   · Aprobar, bajar del sugerido y configurar: solo Jahnn.
 * Precios, costos, mínimo y total se calculan SIEMPRE aquí: lo que mande el navegador no cuenta, salvo el precio escrito,
 * que se compara con el sugerido recién calculado. Sin las tablas (SQL sin pegar) responde `falta: true` y nada se rompe.
 */

import { neon } from "@neondatabase/serverless";
import { getSessionRole } from "@/lib/session-access";
import { getToday } from "@/lib/utils";
import { tasaEn, validarTasa, type TasaImpuesto } from "@/lib/tasa-impuesto";
import { calcular, precioColaborador, validarElecciones, type Elecciones, type Resultado } from "@/lib/cotizador/calculo";
import { leerCargos, sumarSoles, totalCargos, type Cargo } from "@/lib/cotizador/cargos";
import { limpiarConfig, validarConfig, type ConfigCotizador } from "@/lib/cotizador/config";
import { textoParte } from "@/lib/cotizador/mensaje";
import {
  accesoCotizador, estadoEfectivo, motivoNoExportable, NO_ELIMINA, precioAutorizado, puedeEliminar, sedePorId, SEDES_COTIZADOR, validaHasta, validarCalculo, validarEntrada, validarPartes,
  type Acceso, type EntradaCotizacion, type Estado,
} from "@/lib/cotizador/reglas";
import {
  actualizarCotizacion, crearCotizacion, eliminarFila, faltaMigracion, insumosViejos, leerAjustes, leerCotizacion, leerProductos, listarCotizaciones, productosParaCalcular,
  type DatosGuardar, type ProductoCotizador,
} from "@/lib/cotizador/sql";
import { avisosPublicos, textoDescuentoDe, vistaCalculo, vistaCotizacion, type InternoGuardado, type PartePublica, type VistaCalculo, type VistaCotizacion } from "@/lib/cotizador/vista";

const sql = neon(process.env.DATABASE_URL!);

type Falla = { ok: false; error: string; falta?: true };
const SIN_ACCESO: Falla = { ok: false, error: "Sin acceso al cotizador." };
const SIN_TABLAS: Falla = { ok: false, falta: true, error: "El cotizador todavía no está activado: falta pegar el SQL en Neon." };
const NO_EXISTE: Falla = { ok: false, error: "No encuentro esa cotización." };
const CAMBIO: Falla = { ok: false, error: "Alguien cambió esta cotización mientras la veías. Vuelve a abrirla." };

function falla(e: unknown, donde: string, texto: string): Falla {
  if (faltaMigracion(e)) return SIN_TABLAS;
  console.error(`[cotizador:${donde}]`, e);
  return { ok: false, error: texto };
}

const acceso = async (): Promise<Acceso | null> => accesoCotizador(await getSessionRole());

/** Las sedes que toca esta llamada: la pedida si la sesión la puede ver; sin pedir ninguna, todas las suyas. */
function sedesDe(a: Acceso, sede: string | null): number[] {
  if (!sede) return a.sedes;
  const s = SEDES_COTIZADOR.find((x) => x.code === sede);
  return s && a.sedes.includes(s.id) ? [s.id] : [];
}

export type FilaLista = { id: string; numero: string; sede: string; cliente: string; fechaEvento: string; personas: number; precio: number; total: number; estado: Estado; noAprobada: boolean; colaborador: string | null };

export async function listarCotizador(sede: string | null): Promise<{ ok: true; filas: FilaLista[]; verCostos: boolean; decide: boolean; firma: string } | Falla> {
  const a = await acceso();
  const sedes = a ? sedesDe(a, sede) : [];
  if (!a || sedes.length === 0) return SIN_ACCESO;
  try {
    const hoy = getToday();
    const filas = (await listarCotizaciones(sql, sedes)).map((f): FilaLista => ({
      id: f.id, numero: f.numero, sede: sedePorId(f.businessId)?.nombre ?? "", cliente: f.cliente, fechaEvento: f.fechaEvento, personas: f.personas,
      precio: f.precio, total: f.total, estado: estadoEfectivo(f, hoy), colaborador: f.colaborador ?? null, noAprobada: f.estado === "borrador" && f.aprobacion === "no_aprobada",
    }));
    return { ok: true, filas, verCostos: a.verCostos, decide: a.decide, firma: a.firma };
  } catch (e) {
    return falla(e, "listar", "No pude leer las cotizaciones. Reintenta.");
  }
}

export type ProductoLista = { ref: string; nombre: string; seccion: string; precio: number; temporada: number[] | null };
export type Plantilla = { id: string; nombre: string; partes: EntradaCotizacion["partes"]; propia: boolean };

/** Lo que necesita el formulario: productos con su precio de carta, atajos y plantillas. Sin costos para nadie. */
export async function getFormularioCotizador(): Promise<{ ok: true; productos: ProductoLista[]; atajos: { nombre: string; refs: string[] }[]; plantillas: Plantilla[]; descuentoColaborador: number } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const [productos, { config }, plantillas] = await Promise.all([
      productosParaCalcular(sql), leerAjustes(sql),
      sql`SELECT id::text, nombre, partes, business_id AS "businessId" FROM cotizador_plantillas
          WHERE activa AND (business_id IS NULL OR business_id = ANY(${a.sedes}::int[])) ORDER BY nombre` as unknown as Promise<{ id: string; nombre: string; partes: EntradaCotizacion["partes"]; businessId: number | null }[]>,
    ]);
    if (productos.length === 0) return { ok: false, error: "No pude leer la carta. Reintenta en un momento." };
    return {
      ok: true, descuentoColaborador: config.descuentoColaborador,
      productos: productos.map((p) => ({ ref: p.ref, nombre: p.nombre, seccion: p.seccion, precio: p.precio, temporada: p.temporada })),
      atajos: config.atajos.map((x) => ({ nombre: x.nombre, refs: x.refs })),
      plantillas: plantillas.map((p) => ({ id: p.id, nombre: p.nombre, partes: p.partes, propia: a.verCostos || p.businessId !== null })),
    };
  } catch (e) {
    return falla(e, "formulario", "No pude abrir el formulario. Reintenta.");
  }
}

type Armado = { r: Resultado; partes: PartePublica[]; interno: InternoGuardado; avisos: string[]; nombres: Map<string, string>; tasa: number; config: ConfigCotizador; precioColaborador: number | null };

/** El cálculo completo con los datos del servidor. Con `colaborador` (su nombre) el precio es el del beneficio, salvo que se escriba otro. */
async function armar(e: Pick<EntradaCotizacion, "fechaEvento" | "personas" | "partes">, precio: number | null, productos: ProductoCotizador[], hoy: string, colaborador: string | null, cargos: Cargo[]): Promise<{ ok: true; d: Armado } | Falla> {
  const { config, tasas } = await leerAjustes(sql);
  const tasa = tasaEn(tasas, e.fechaEvento);
  if (tasa === null) return { ok: false, error: "No hay una tasa de impuesto cargada para esa fecha." };
  const porRef = new Map(productos.map((p) => [p.ref, p]));
  const usados = new Map<string, ProductoCotizador>();
  for (const ref of e.partes.flatMap((p) => p.refs)) {
    const p = porRef.get(ref);
    if (!p) return { ok: false, error: "Un producto del combo ya no está en la carta. Quítalo y elige otro." };
    usados.set(ref, p);
  }
  const partesCalculo = e.partes.map((p) => ({ nombre: p.nombre.trim(), unidades: p.unidades, opciones: p.refs.map((ref) => usados.get(ref)!) }));
  const cuenta = (p: number | null) => calcular({ partes: partesCalculo, personas: e.personas, tasa, tramos: config.tramos, margenMinimo: config.margenMinimo, precio: p });
  let r = cuenta(colaborador === null ? precio : null);
  const conBeneficio = colaborador === null ? null : precioColaborador(r, config.descuentoColaborador);
  if (colaborador !== null) {
    const p = precio ?? conBeneficio;
    if (p === null || p >= r.sugerido) return { ok: false, error: "El precio de grupo ya es igual o mejor que el de colaborador. Quita el beneficio o escribe un precio menor." };
    r = cuenta(p);
  }
  const viejos = insumosViejos([...usados.values()], hoy);
  return {
    ok: true,
    d: {
      r, tasa, config, precioColaborador: conBeneficio,
      partes: partesCalculo.map((p) => ({ nombre: p.nombre, unidades: p.unidades, texto: textoParte(p, config.atajos), opciones: p.opciones.map((o) => ({ ref: o.ref, nombre: o.nombre, precio: o.precio })) })),
      interno: { margenMinimo: config.margenMinimo, costos: Object.fromEntries([...usados].map(([ref, p]) => [ref, p.costo])), resultado: r.interno, viejos, ...(colaborador !== null ? { colaborador: { nombre: colaborador, porcentaje: r.precio === conBeneficio ? config.descuentoColaborador : null } } : {}), ...(cargos.length ? { cargos } : {}) },
      // La carta guarda un solo precio por producto (el de hoy): para un evento futuro se avisa.
      avisos: avisosPublicos(r, { preciosDeHoy: e.fechaEvento > hoy, hayViejos: viejos.length > 0 }),
      nombres: new Map([...usados].map(([ref, p]) => [ref, p.nombre])),
    },
  };
}

const precioEscrito = (p: number | null | undefined): number | null | "malo" => {
  if (p === null || p === undefined) return null;
  return Number.isFinite(p) && p > 0 && p < 10000 ? Math.round(p * 100) / 100 : "malo";
};

export async function calcularCotizacion(e: Pick<EntradaCotizacion, "fechaEvento" | "personas" | "partes"> & { precio: number | null; beneficio?: boolean; cargos?: unknown }): Promise<{ ok: true; calculo: VistaCalculo } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  const hoy = getToday();
  const mal = validarCalculo(e, hoy);
  if (mal) return { ok: false, error: mal };
  const precio = precioEscrito(e.precio);
  if (precio === "malo") return { ok: false, error: "Escribe un precio mayor a cero." };
  const cg = leerCargos(e.cargos, true);
  if (!cg.ok) return cg;
  try {
    const x = await armar(e, precio, await productosParaCalcular(sql), hoy, e.beneficio === true ? "" : null, cg.cargos);
    if (!x.ok) return x;
    return { ok: true, calculo: { ...vistaCalculo(x.d.r, x.d.avisos, x.d.interno, x.d.nombres, a.verCostos, e.personas), precioColaborador: x.d.precioColaborador } };
  } catch (err) {
    return falla(err, "calcular", "No pude calcular. Reintenta.");
  }
}

/** Crea o vuelve a guardar (borrador o por aprobar). Bajo el sugerido o con beneficio de colaborador: Jahnn la guarda aprobada; los demás solo pidiendo aprobación. */
export async function guardarCotizacion(e: EntradaCotizacion & {
  precio: number | null; id?: string | null; version?: number; pedirAprobacion?: boolean; nota?: string | null;
  /** Nombre del colaborador que recibe el beneficio; null o ausente = precio normal. */
  colaborador?: string | null;
  /** Packaging, delivery y servicio; se revisan en `leerCargos`. */
  cargos?: unknown;
}): Promise<{ ok: true; cotizacion: VistaCotizacion } | Falla> {
  const a = await acceso();
  const [sede] = a ? sedesDe(a, String(e?.sede ?? "-")) : [];
  if (!a || !sede) return SIN_ACCESO;
  const hoy = getToday();
  const mal = validarEntrada(e, hoy);
  if (mal) return { ok: false, error: mal };
  const precio = precioEscrito(e.precio);
  if (precio === "malo") return { ok: false, error: "Escribe un precio mayor a cero." };
  const colaborador = typeof e.colaborador === "string" ? e.colaborador.trim() : null;
  if (colaborador !== null && (!colaborador || colaborador.length > 100)) return { ok: false, error: "Escribe el nombre del colaborador." };
  const cg = leerCargos(e.cargos, true);
  if (!cg.ok) return cg;
  try {
    const x = await armar(e, precio, await leerProductos(sql), hoy, colaborador, cg.cargos);
    if (!x.ok) return x;
    const { r, tasa, config } = x.d;
    const cumple = precioAutorizado({ precio: r.precio, sugerido: r.sugerido, minimo: r.minimo, aprobada: false, colaborador: colaborador !== null });
    if (!cumple && !a.decide && !e.pedirAprobacion) {
      if (colaborador !== null) return { ok: false, error: "El beneficio de colaborador lo aprueba Jahnn: usa «Pedir aprobación»." };
      return { ok: false, error: r.minimo === null ? "Falta el costo de un producto: usa «Pedir aprobación»." : `El precio sugerido es S/ ${r.sugerido.toFixed(2)}. Para cobrar menos, usa «Pedir aprobación».` };
    }
    const nota = (e.nota ?? "").trim().slice(0, 300) || null;
    const d: DatosGuardar = {
      businessId: sede, cliente: e.cliente.trim(), contacto: (e.contacto ?? "").trim() || null, fechaEvento: e.fechaEvento, hora: e.hora || null, personas: e.personas,
      partes: x.d.partes, regularMin: r.regularMin, regularMax: r.regularMax, descuentoMax: r.descuentoMax, descuentoTexto: textoDescuentoDe(r, x.d.interno.colaborador),
      sugerido: r.sugerido, minimo: r.minimo, precio: r.precio, total: sumarSoles(r.total, totalCargos(cg.cargos, e.personas)), tasa, avisos: x.d.avisos, interno: x.d.interno,
      estado: cumple || a.decide ? "borrador" : "por_aprobar", aprobada: !cumple && a.decide, solicitudNota: cumple || a.decide ? null : nota,
      emitidaEl: hoy, validaHasta: validaHasta(hoy, config.vigenciaDias, e.fechaEvento),
      condiciones: [config.condiciones, config.adelanto, config.cancelacion].filter(Boolean), firma: a.firma,
    };
    let id = e.id ?? null;
    if (id) {
      const antes = await leerCotizacion(sql, id, a.sedes);
      if (!antes) return NO_EXISTE;
      if (antes.businessId !== sede) return { ok: false, error: "Una cotización no cambia de sede: su número es de esa sede. Duplícala." };
      if (antes.estado !== "borrador" && antes.estado !== "por_aprobar") return { ok: false, error: "Ya se envió: no se puede cambiar. Duplícala para hacer otra." };
      if (!(await actualizarCotizacion(sql, id, Number(e.version) || 0, a.sedes, d))) return CAMBIO;
    } else {
      id = await crearCotizacion(sql, d, sedePorId(sede)!.prefijo);
    }
    const f = await leerCotizacion(sql, id, a.sedes);
    return f ? { ok: true, cotizacion: vistaCotizacion(f, hoy, a.verCostos) } : NO_EXISTE;
  } catch (err) {
    return falla(err, "guardar", "No pude guardar la cotización. Reintenta.");
  }
}

export async function getCotizacion(id: string): Promise<{ ok: true; cotizacion: VistaCotizacion } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const f = await leerCotizacion(sql, String(id), a.sedes);
    return f ? { ok: true, cotizacion: vistaCotizacion(f, getToday(), a.verCostos) } : NO_EXISTE;
  } catch (e) {
    return falla(e, "leer", "No pude abrir la cotización. Reintenta.");
  }
}

/** Enviar, rechazar o deshacer. El UPDATE exige la versión y el estado de partida: dos clics a la vez no se pisan. */
export async function cambiarEstadoCotizacion(id: string, version: number, accion: "enviar" | "rechazar" | "deshacer"): Promise<{ ok: true; cotizacion: VistaCotizacion } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const hoy = getToday();
    const f = await leerCotizacion(sql, String(id), a.sedes);
    if (!f) return NO_EXISTE;
    const paso = accion === "enviar" ? { de: ["borrador"], a: "enviada" } : accion === "rechazar" ? { de: ["enviada"], a: "rechazada" } : accion === "deshacer" ? { de: ["aceptada", "rechazada"], a: "enviada" } : null;
    if (!paso || !paso.de.includes(f.estado)) return { ok: false, error: "Esa cotización ya cambió de estado. Vuelve a abrirla." };
    if (accion === "enviar") {
      const no = motivoNoExportable({ estado: f.estado, precio: f.precio, sugerido: f.sugerido, minimo: f.minimo, aprobada: f.aprobacion === "aprobada", colaborador: !!f.interno.colaborador, validaHasta: f.validaHasta }, hoy);
      if (no) return { ok: false, error: no };
    }
    const r = (await sql`UPDATE cotizaciones SET estado = ${paso.a}, version = version + 1, actualizado_por = ${a.firma}, actualizado_en = now()
      WHERE id = ${f.id}::uuid AND version = ${Number(version) || 0} AND estado = ${f.estado} RETURNING id`) as unknown[];
    if (r.length === 0) return CAMBIO;
    return getCotizacion(f.id);
  } catch (e) {
    return falla(e, "estado", "No pude cambiar el estado. Reintenta.");
  }
}

/** Aceptar (con o sin cantidades) o corregir las cantidades de una aceptada. */
export async function aceptarCotizacion(id: string, version: number, elecciones: Elecciones | null): Promise<{ ok: true; cotizacion: VistaCotizacion } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const f = await leerCotizacion(sql, String(id), a.sedes);
    if (!f) return NO_EXISTE;
    const estado = estadoEfectivo(f, getToday());
    if (estado === "vencida") return { ok: false, error: "Ya venció. Duplícala para cotizar con los precios de hoy." };
    if (estado !== "enviada" && estado !== "aceptada") return { ok: false, error: "Primero márcala como enviada." };
    if (elecciones) {
      const mal = validarElecciones(f.partes, elecciones, f.personas);
      if (mal) return { ok: false, error: mal };
    }
    const r = (await sql`UPDATE cotizaciones SET estado = 'aceptada', elecciones = ${elecciones ? JSON.stringify(elecciones) : null}::jsonb,
      version = version + 1, actualizado_por = ${a.firma}, actualizado_en = now()
      WHERE id = ${f.id}::uuid AND version = ${Number(version) || 0} AND estado IN ('enviada', 'aceptada') RETURNING id`) as unknown[];
    if (r.length === 0) return CAMBIO;
    return getCotizacion(f.id);
  } catch (e) {
    return falla(e, "aceptar", "No pude guardar. Reintenta.");
  }
}

/** Sale de la lista, pero la fila queda guardada (ver `eliminarFila`). La versión evita eliminar algo distinto de lo que se vio. */
export async function eliminarCotizacion(id: string, version: number): Promise<{ ok: true } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const f = await leerCotizacion(sql, String(id), a.sedes);
    if (!f) return NO_EXISTE;
    if (!puedeEliminar(f, a)) return { ok: false, error: NO_ELIMINA };
    return (await eliminarFila(sql, f.id, Number(version) || 0, a.firma)) ? { ok: true } : CAMBIO;
  } catch (e) {
    return falla(e, "eliminar", "No pude eliminarla. Reintenta.");
  }
}

/** Solo Jahnn. La versión ata la aprobación al precio que él vio en pantalla. */
export async function resolverAprobacion(id: string, version: number, aprobar: boolean, nota: string | null): Promise<{ ok: true; cotizacion: VistaCotizacion } | Falla> {
  const a = await acceso();
  if (!a?.decide) return { ok: false, error: "Solo Jahnn aprueba precios por debajo del sugerido y beneficios de colaborador." };
  try {
    if (!(await leerCotizacion(sql, String(id), a.sedes))) return NO_EXISTE;
    const r = (await sql`UPDATE cotizaciones SET estado = 'borrador', aprobacion = ${aprobar === true ? "aprobada" : "no_aprobada"}, respuesta_nota = ${(nota ?? "").trim().slice(0, 300) || null}::text,
      aprobacion_por = ${a.firma}, aprobacion_en = now(), version = version + 1, actualizado_por = ${a.firma}, actualizado_en = now()
      WHERE id = ${id}::uuid AND version = ${Number(version) || 0} AND estado = 'por_aprobar' RETURNING id`) as unknown[];
    if (r.length === 0) return CAMBIO;
    return getCotizacion(id);
  } catch (e) {
    return falla(e, "aprobar", "No pude guardar tu respuesta. Reintenta.");
  }
}

/** Guarda el combo para volver a usarlo (sin precios). La de una administradora es de su sede; la de dirección, de las dos. */
export async function guardarPlantilla(nombre: string, partes: EntradaCotizacion["partes"]): Promise<{ ok: true } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  const n = String(nombre ?? "").trim();
  if (!n || n.length > 60) return { ok: false, error: "Ponle un nombre corto a la plantilla." };
  const mal = validarPartes(partes);
  if (mal) return { ok: false, error: mal };
  try {
    const limpias = partes.map((p) => ({ nombre: p.nombre.trim(), unidades: p.unidades, refs: p.refs }));
    await sql`INSERT INTO cotizador_plantillas (business_id, nombre, partes, creado_por) VALUES (${a.verCostos ? null : a.sedes[0]}::int, ${n}, ${JSON.stringify(limpias)}::jsonb, ${a.firma})`;
    return { ok: true };
  } catch (e) {
    return falla(e, "plantilla", "No pude guardar la plantilla. Reintenta.");
  }
}

/** Quita una plantilla de la lista (queda guardada como inactiva). La administradora, solo las de su sede. */
export async function quitarPlantilla(id: string): Promise<{ ok: true } | Falla> {
  const a = await acceso();
  if (!a) return SIN_ACCESO;
  try {
    const r = (await sql`UPDATE cotizador_plantillas SET activa = false WHERE id::text = ${String(id)} AND (business_id = ANY(${a.sedes}::int[]) OR ${a.verCostos}::boolean) RETURNING id`) as unknown[];
    return r.length === 1 ? { ok: true } : { ok: false, error: "Esa plantilla la quita la dirección." };
  } catch (e) {
    return falla(e, "quitar-plantilla", "No pude quitar la plantilla. Reintenta.");
  }
}

export async function getConfigCotizador(): Promise<{ ok: true; config: ConfigCotizador; tasas: TasaImpuesto[]; productos: ProductoLista[] } | Falla> {
  const a = await acceso();
  if (!a?.decide) return { ok: false, error: "Solo Jahnn ve la configuración." };
  try {
    const [{ config, tasas }, productos] = await Promise.all([leerAjustes(sql), productosParaCalcular(sql)]);
    return { ok: true, config, tasas, productos: productos.map((p) => ({ ref: p.ref, nombre: p.nombre, seccion: p.seccion, precio: p.precio, temporada: p.temporada })) };
  } catch (e) {
    return falla(e, "config", "No pude leer la configuración. Reintenta.");
  }
}

export async function guardarConfigCotizador(config: ConfigCotizador): Promise<{ ok: true } | Falla> {
  const a = await acceso();
  if (!a?.decide) return { ok: false, error: "Solo Jahnn cambia la configuración." };
  const mal = validarConfig(config);
  if (mal) return { ok: false, error: mal };
  try {
    await sql`INSERT INTO cotizador_config (id, valor, actualizado_por) VALUES (1, ${JSON.stringify(limpiarConfig(config))}::jsonb, ${a.firma})
      ON CONFLICT (id) DO UPDATE SET valor = EXCLUDED.valor, actualizado_por = EXCLUDED.actualizado_por, actualizado_en = now()`;
    return { ok: true };
  } catch (e) {
    return falla(e, "guardar-config", "No pude guardar la configuración. Reintenta.");
  }
}

/** Agrega una tasa o corrige la de esa fecha. Las cotizaciones ya guardadas conservan la suya. */
export async function guardarTasaImpuesto(t: TasaImpuesto): Promise<{ ok: true } | Falla> {
  const a = await acceso();
  if (!a?.decide) return { ok: false, error: "Solo Jahnn cambia la tasa de impuesto." };
  const mal = validarTasa(t);
  if (mal) return { ok: false, error: mal };
  try {
    await sql`INSERT INTO tasas_impuesto (desde, tasa, actualizado_por) VALUES (${t.desde}::date, ${t.tasa}, ${a.firma})
      ON CONFLICT (desde) DO UPDATE SET tasa = EXCLUDED.tasa, actualizado_por = EXCLUDED.actualizado_por, actualizado_en = now()`;
    return { ok: true };
  } catch (e) {
    return falla(e, "guardar-tasa", "No pude guardar la tasa. Reintenta.");
  }
}
