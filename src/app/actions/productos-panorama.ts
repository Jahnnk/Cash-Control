"use server";

/**
 * Qué se vendió este mes · Actions.
 *
 * Pedido de Jahnn (21-sep-2026): que su informe de ventas de Fonavi (panorama
 * del mes, top 10 por ingresos y ranking de postres) esté también en el panel
 * de cada administrador, en el panel de Grupo y en el deck de la reunión.
 *
 * La fuente es la carga de los sábados: el reporte "Platos con mayor rotación"
 * de Byte que sube cada sede (`product_period_sales`). El mes es la suma de
 * sus períodos, y el rango que se muestra es el que de verdad está cargado —
 * nunca el mes entero si solo llegó hasta el día 19.
 *
 * Acceso: dirección ve las tres sedes; el administrador, solo la suya.
 */

import { neon } from "@neondatabase/serverless";
import { activeBusinessId } from "@/lib/active-business";
import { getSessionRole, puedeLeerDireccion } from "@/lib/session-access";
import { armarPanorama, type PanoramaProductos, type FilaProducto } from "@/lib/productos/panorama";
import { armarTrimestral, type InformeTrimestral } from "@/lib/productos/trimestral";
import { reglaOchentaVeinte, type Pareto } from "@/lib/productos/ochenta-veinte";
import type { PeriodoCargado } from "@/lib/productos/cobertura-rotacion";
import {
  armarCandidatos, plazoDe, type AccionPlan, type Archivado, type Candidato, type Decision, type MotivoArchivo, type PlanConResultado,
  type PlanSede, type ProductoEnSede, type ResultadoCandidatos, type SedeCandidatos,
} from "@/lib/productos/candidatos";
import { claveCarta } from "@/lib/productos/carta-archivo";
import { claveByte, enlazarCosto, type CostoCarta } from "@/lib/productos/costos-carta";
import { unirPorFicha } from "@/lib/productos/unir-por-ficha";
import { mesLima } from "@/lib/productos/carta-sistema";
import { armarMatriz, fichaDeProducto, type Cuadrante, type FichaProducto, type ProductoMatriz } from "@/lib/productos/matriz-carta";
import type { MenuCarta } from "@/lib/productos/carta-menu";
import { TEXTO_TENDENCIA } from "@/lib/productos/tendencia";
import { medirPruebas, type ResultadoPrueba, type SemanaSede } from "@/lib/productos/prueba-precios";
import type { MesCostos } from "@/lib/productos/cuando-subir";
import { historialDePrecios, type FotoPrecio, type HistorialPrecios } from "@/lib/productos/insumos-precios";
import { cifrasDeSedeEnMes, hoyLima } from "@/lib/seis-cifras-sql";
import { rentabilidadDeSede, type RentabilidadSede } from "@/lib/productos/rentabilidad";
import { leerCatalogo } from "@/lib/catalogo-costos-sql";
import { leerCarta, leerCartaConCostos } from "@/lib/carta-sql";
import { coberturaDeRangos, PRIMER_MES_PRODUCTOS, type Cobertura } from "@/lib/productos/cobertura-datos";
import { CAFETERIAS, IDS_CAFETERIAS, NOMBRE_CAFETERIAS, juntarFilas, juntarRango } from "@/lib/productos/cafeterias";
import { confiabilidadDelMes } from "@/lib/productos/confiabilidad-sql";
import { evaluarReporteProductos } from "@/lib/productos/confiabilidad";
import { armarHistorial, type FilaRotacion, type HistorialProductos, type MesSede } from "@/lib/productos/historial-producto";
import { ATELIER, VISTAS_ATELIER, esCanalAtelier, filtrarPorCanal, repartoPorCanal, sedeReal, type RepartoCanal } from "@/lib/productos/canal-atelier";
import type { VentasDelMes } from "@/lib/productos/estado-reportes";
import { semanasDeCortes, type Corte } from "@/lib/productos/semanas";
import { armarAtelier, aplicarArchivoAtelier, CLAVE_ATELIER, type ResultadoAtelier } from "@/lib/productos/atelier-sacar";
import { cruzar, type Cruce, type LineaMerma, type LineaVenta } from "@/lib/productos/cruce-atelier";
import { semanaPorFamilias, type SemanaFamilias } from "@/lib/productos/comparativo";

const sql = neon(process.env.DATABASE_URL!);

const SEDES: { id: number; nombre: string }[] = [
  { id: 2, nombre: "Fonavi" },
  { id: 3, nombre: "Centro" },
  { id: 1, nombre: "Atelier" },
];

export type PanoramaDeSede = {
  businessId: number;
  sede: string;
  /** null = esa sede todavía no tiene cargado el reporte del mes. */
  panorama: PanoramaProductos | null;
  /** Cuándo se subió el último reporte del mes (para saber qué tan fresco es). */
  cargadoEl: string | null;
  /** El reporte del mes no cuadra con la venta de Byte (lib/productos/confiabilidad.ts): por qué. null = confiable. */
  aviso?: string | null;
};

type Res<T> = ({ ok: true } & T) | { ok: false; error: string };

function mesValido(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

/**
 * Las filas del mes que CUENTAN: `rotacion_efectiva` deja pasar todo lo que
 * subió dirección y, de la sede, solo los períodos que dirección no cubrió
 * (regla del 22-sep-2026). Antes de esa migración, todo cuenta igual.
 */
async function filasDelMes(bId: number, month: string): Promise<{ filas: FilaProducto[]; desde: string | null; hasta: string | null }> {
  try {
    const filas = (await sql`
      SELECT product_name_raw AS nombre, SUM(units)::float AS unidades, SUM(revenue)::float AS ingresos
      FROM rotacion_efectiva(${bId}, ${month}) GROUP BY 1
    `) as unknown as { nombre: string; unidades: number; ingresos: number }[];
    const r = (await sql`
      SELECT MIN(period_start)::text AS desde, MAX(period_end)::text AS hasta FROM rotacion_efectiva(${bId}, ${month})
    `) as unknown as { desde: string | null; hasta: string | null }[];
    return { filas, desde: r[0]?.desde ?? null, hasta: r[0]?.hasta ?? null };
  } catch {
    const filas = (await sql`
      SELECT product_name_raw AS nombre, SUM(units)::float AS unidades, SUM(revenue)::float AS ingresos
      FROM product_period_sales WHERE business_id = ${bId} AND month = ${month} GROUP BY 1
    `) as unknown as { nombre: string; unidades: number; ingresos: number }[];
    const r = (await sql`
      SELECT MIN(period_start)::text AS desde, MAX(period_end)::text AS hasta
      FROM product_period_sales WHERE business_id = ${bId} AND month = ${month}
    `) as unknown as { desde: string | null; hasta: string | null }[];
    return { filas, desde: r[0]?.desde ?? null, hasta: r[0]?.hasta ?? null };
  }
}

/**
 * Las filas de UNA sede, o de Fonavi + Centro juntas si `bId` es CAFETERIAS (0): el mismo
 * producto suma sus unidades e ingresos y el rango es del primer al último día cargado.
 */
async function filasPara(bId: number, month: string): Promise<{ filas: FilaProducto[]; desde: string | null; hasta: string | null }> {
  // Atelier por canal (Y- cafeterías / P- B2B): las filas de Atelier, solo las de ese canal (22-oct-2026).
  if (esCanalAtelier(bId)) {
    const a = await filasDelMes(ATELIER, month);
    return { ...a, filas: filtrarPorCanal(a.filas, bId) };
  }
  if (bId !== CAFETERIAS) return filasDelMes(bId, month);
  const partes = await Promise.all(IDS_CAFETERIAS.map((id) => filasDelMes(id, month)));
  const r = juntarRango(partes);
  return { filas: juntarFilas(partes.map((x) => x.filas)), desde: r?.desde ?? null, hasta: r?.hasta ?? null };
}

/**
 * Por qué el reporte de productos de ese mes no es confiable (null = sí lo es). «Fonavi + Centro» mira las dos; las vistas
 * por canal, Atelier entero (22-oct-2026).
 */
async function avisoDelMes(bId: number, month: string): Promise<string | null> {
  const ids = bId === CAFETERIAS ? IDS_CAFETERIAS : [sedeReal(bId)];
  for (const id of ids) {
    try {
      const c = await confiabilidadDelMes(sql as never, id, month);
      if (!c.confiable) return c.motivo;
    } catch { /* sin poder comprobarlo no se marca */ }
  }
  return null;
}

/** Las filas de un mes para comparar varios meses: si el reporte no es confiable, ese mes no entra (y se dice). */
async function filasParaHistorial(bId: number, month: string, fuera: { mes: string; motivo: string }[]) {
  const motivo = await avisoDelMes(bId, month);
  if (motivo) { fuera.push({ mes: month, motivo }); return { filas: [] as FilaProducto[], desde: null, hasta: null }; }
  return filasPara(bId, month);
}

async function panoramaDe(bId: number, month: string): Promise<PanoramaProductos | null> {
  const { filas, desde, hasta } = await filasPara(bId, month);
  if (filas.length === 0 || !desde || !hasta) return null;
  return armarPanorama(filas, desde, hasta);
}

function mesesAntes(hasta: string, n: number): string[] {
  const [y, m] = hasta.split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

/** El panorama de UNA sede (la activa, o la que pida dirección). */
export async function getPanoramaProductos(month: string, businessId?: number): Promise<Res<{ data: PanoramaDeSede }>> {
  if (!mesValido(month)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (!role) return { ok: false, error: "Sin acceso." };
  const bId = businessId ?? (await activeBusinessId());
  if (role.kind === "admin" && role.sede !== sedeReal(bId)) return { ok: false, error: "Sin acceso a esta sede." };
  if (role.kind !== "admin" && role.kind !== "full") return { ok: false, error: "Sin acceso." };
  try {
    const [panorama, cargado, aviso] = await Promise.all([
      panoramaDe(bId, month),
      sql`SELECT MAX(imported_at)::text AS c FROM product_period_sales WHERE business_id = ${sedeReal(bId)} AND month = ${month}` as unknown as Promise<{ c: string | null }[]>,
      avisoDelMes(bId, month),
    ]);
    return {
      ok: true,
      data: {
        businessId: bId,
        sede: VISTAS_ATELIER.find((v) => v.id === bId && esCanalAtelier(bId))?.nombre ?? SEDES.find((s) => s.id === bId)?.nombre ?? `Sede ${bId}`,
        panorama,
        cargadoEl: cargado[0]?.c ?? null,
        aviso,
      },
    };
  } catch (e) {
    console.error("[getPanoramaProductos] failed:", e);
    return { ok: false, error: "No se pudo leer la rotación de productos." };
  }
}

/**
 * El historial de todos los productos, sede por sede y mes a mes (hasta `hastaMes`, `meses` hacia atrás), para el buscador
 * de producto (24-oct-2026). Una consulta por sede; la búsqueda y los periodos se resuelven en la pantalla.
 * `soloSede`: en la página de una sede, solo esa.
 */
export async function getHistorialProductos(hastaMes: string, meses = 12, soloSede: number | null = null): Promise<Res<{ data: HistorialProductos }>> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  const lista = mesesAntes(hastaMes, Math.min(12, Math.max(1, meses)));
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  try {
    const sedes = await Promise.all(SEDES.filter((x) => soloSede === null || x.id === sedeReal(soloSede)).map(async (s) => {
      const filas = (await sql`
        SELECT m AS mes, r.product_name_raw AS nombre, SUM(r.units)::float AS unidades, SUM(r.revenue)::float AS ingresos,
               MIN(r.period_start)::text AS desde, MAX(r.period_end)::text AS hasta
        FROM unnest(${lista}::text[]) AS m CROSS JOIN LATERAL rotacion_efectiva(${s.id}, m) r
        GROUP BY 1, 2
      `) as (FilaRotacion & { desde: string; hasta: string })[];
      // Lo que cubre cada mes y su total; ¿cuadra con la venta de Byte de esos días? (lib/productos/confiabilidad.ts)
      const porMes = new Map<string, MesSede>();
      for (const f of filas) {
        const m = porMes.get(f.mes) ?? { mes: f.mes, total: 0, desde: f.desde, hasta: f.hasta, confiable: true };
        m.total += f.ingresos;
        if (f.desde < (m.desde ?? f.desde)) m.desde = f.desde;
        if (f.hasta > (m.hasta ?? f.hasta)) m.hasta = f.hasta;
        porMes.set(f.mes, m);
      }
      const rangos = [...porMes.values()];
      if (rangos.length > 0) {
        const ini = rangos.reduce((a, m) => (m.desde! < a ? m.desde! : a), rangos[0].desde!);
        const fin = rangos.reduce((a, m) => (m.hasta! > a ? m.hasta! : a), rangos[0].hasta!);
        const byte = (await sql`
          SELECT date::text AS fecha, total::float AS total FROM byte_ventas_efectiva WHERE business_id = ${s.id} AND date BETWEEN ${ini} AND ${fin}
        `) as { fecha: string; total: number }[];
        for (const m of rangos) {
          const venta = byte.filter((b) => b.fecha >= m.desde! && b.fecha <= m.hasta!).reduce((t, b) => t + b.total, 0);
          m.confiable = evaluarReporteProductos({ sede: s.nombre, mes: m.mes, productos: m.total, byte: venta }).confiable;
        }
      }
      return { id: s.id, nombre: s.nombre, filas: filas.map(({ mes, nombre, unidades, ingresos }) => ({ mes, nombre, unidades, ingresos })), meses: rangos };
    }));
    return { ok: true, data: armarHistorial({ meses: lista, hoy, sedes }) };
  } catch (e) {
    console.error("[getHistorialProductos] failed:", e);
    return { ok: false, error: "No se pudo leer el historial de productos." };
  }
}

/** Cuánto vendió Atelier en el mes por canal: a las cafeterías (Y-), a otros B2B (P-) y sub-recetas (22-oct-2026). */
export async function getRepartoCanalAtelier(month: string): Promise<Res<{ data: RepartoCanal | null }>> {
  if (!mesValido(month)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role) && !(role?.kind === "admin" && role.sede === ATELIER)) return { ok: false, error: "Sin acceso." };
  try {
    const { filas } = await filasDelMes(ATELIER, month);
    return { ok: true, data: filas.length ? repartoPorCanal(filas) : null };
  } catch (e) {
    console.error("[getRepartoCanalAtelier] failed:", e);
    return { ok: false, error: "No se pudo leer la venta de Atelier por canal." };
  }
}

/** Las tres sedes, para el panel de Grupo y el deck de la reunión. */
export async function getPanoramaProductosGrupo(month: string): Promise<Res<{ sedes: PanoramaDeSede[] }>> {
  if (!mesValido(month)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  try {
    const sedes = await Promise.all(SEDES.map(async (s) => {
      const [panorama, cargado, aviso] = await Promise.all([
        panoramaDe(s.id, month),
        sql`SELECT MAX(imported_at)::text AS c FROM product_period_sales WHERE business_id = ${s.id} AND month = ${month}` as unknown as Promise<{ c: string | null }[]>,
        avisoDelMes(s.id, month),
      ]);
      return { businessId: s.id, sede: s.nombre, panorama, cargadoEl: cargado[0]?.c ?? null, aviso };
    }));
    return { ok: true, sedes };
  } catch (e) {
    console.error("[getPanoramaProductosGrupo] failed:", e);
    return { ok: false, error: "No se pudo leer la rotación de productos." };
  }
}

export type PanoramaCafeterias = PanoramaDeSede & {
  /** Hasta qué día llega lo cargado de cada cafetería (si no coinciden, lo junto es parcial). */
  cubre: { sede: string; desde: string | null; hasta: string | null }[];
};

/** Fonavi + Centro juntas (businessId 0): lo vendido por las dos cafeterías en el mes. Solo dirección. */
export async function getPanoramaCafeterias(month: string): Promise<Res<{ data: PanoramaCafeterias }>> {
  if (!mesValido(month)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  try {
    const [partes, cargado] = await Promise.all([
      Promise.all(IDS_CAFETERIAS.map((id) => filasDelMes(id, month))),
      sql`SELECT MAX(imported_at)::text AS c FROM product_period_sales WHERE business_id = ANY(${IDS_CAFETERIAS}::int[]) AND month = ${month}` as unknown as Promise<{ c: string | null }[]>,
    ]);
    const r = juntarRango(partes);
    const filas = juntarFilas(partes.map((x) => x.filas));
    return {
      ok: true,
      data: {
        businessId: CAFETERIAS, sede: NOMBRE_CAFETERIAS,
        panorama: filas.length > 0 && r ? armarPanorama(filas, r.desde, r.hasta) : null,
        cargadoEl: cargado[0]?.c ?? null,
        aviso: await avisoDelMes(CAFETERIAS, month),
        cubre: IDS_CAFETERIAS.map((id, i) => ({ sede: SEDES.find((x) => x.id === id)!.nombre, desde: partes[i].desde, hasta: partes[i].hasta })),
      },
    };
  } catch (e) {
    console.error("[getPanoramaCafeterias] failed:", e);
    return { ok: false, error: "No se pudo leer la rotación de las cafeterías." };
  }
}

/* ─────────────────────── Informe trimestral ─────────────────────── */

export type InformeTrimestralSede = {
  businessId: number;
  sede: string;
  meses: string[];
  informe: InformeTrimestral | null;
  /** Meses que quedaron fuera porque su reporte de productos no cuadra con Byte (con el porqué). */
  noConfiables?: { mes: string; motivo: string }[];
};

/**
 * El informe trimestral de una sede (el Excel de Jahnn dentro del sistema) y,
 * al lado, la comparación de las tres sedes en los mismos meses.
 */
export async function getInformeTrimestral(hastaMes: string, businessId?: number, meses = 3): Promise<
  Res<{ sede: InformeTrimestralSede; comparativo: { businessId: number; sede: string; ventas: number; unidades: number; familias: { familia: string; pct: number }[] }[] }>
> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const bId = businessId ?? CAFETERIAS;
  const lista = mesesAntes(hastaMes, Math.min(12, Math.max(1, meses)));
  try {
    const fuera: { mes: string; motivo: string }[] = [];
    const armar = async (sede: number) => {
      // Solo se anotan los meses fuera de la sede que se está mirando (las demás van al comparativo).
      const anotar = sede === bId ? fuera : [];
      const datos = await Promise.all(lista.map(async (month) => {
        const { filas, desde, hasta } = await filasParaHistorial(sede, month, anotar);
        return { month, desde: desde ?? `${month}-01`, hasta: hasta ?? `${month}-01`, filas };
      }));
      return datos.some((d) => d.filas.length > 0) ? armarTrimestral(datos) : null;
    };
    // «Fonavi + Centro» (0) también se compara con las demás, y siempre está en la tira de arriba.
    const TODAS = [{ id: CAFETERIAS, nombre: NOMBRE_CAFETERIAS }, ...SEDES];
    const nombreDe = (id: number) => TODAS.find((s) => s.id === id)?.nombre ?? VISTAS_ATELIER.find((v) => v.id === id)?.nombre ?? `Sede ${id}`;
    const otras = TODAS.filter((s) => s.id !== bId);
    const [propio, ...resto] = await Promise.all([armar(bId), ...otras.map((s) => armar(s.id))]);
    const comparativo = [
      { businessId: bId, sede: nombreDe(bId), informe: propio },
      ...otras.map((s, i) => ({ businessId: s.id, sede: s.nombre, informe: resto[i] })),
    ]
      .filter((x) => x.informe)
      .map((x) => ({
        businessId: x.businessId, sede: x.sede,
        ventas: x.informe!.ventas, unidades: x.informe!.unidades,
        familias: x.informe!.familias.map((f) => ({ familia: f.familia as string, pct: f.pct })),
      }));
    return {
      ok: true,
      sede: { businessId: bId, sede: nombreDe(bId), meses: lista, informe: propio, noConfiables: fuera.sort((a, b) => a.mes.localeCompare(b.mes)) },
      comparativo,
    };
  } catch (e) {
    console.error("[getInformeTrimestral] failed:", e);
    return { ok: false, error: "No se pudo armar el informe trimestral." };
  }
}

/* ─────────────────────── Regla 80/20 ─────────────────────── */

export type OchentaVeinteSede = {
  businessId: number;
  sede: string;
  /** El mes (lo cargado del 01 a hoy). */
  mes: Pareto | null;
  /** Los últimos 3 meses, incluido este. */
  tresMeses: Pareto | null;
  meses: string[];
};

/**
 * ¿El 80% de la venta sale del 20% de los productos? Por sede, del mes y de
 * los últimos 3 meses (pedido de Jahnn, 24-sep-2026) para ver la tendencia.
 */
export async function getReglaOchentaVeinte(hastaMes: string): Promise<Res<{ sedes: OchentaVeinteSede[] }>> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  try {
    return { ok: true, sedes: await Promise.all(SEDES.map((s) => ochentaVeintePara(s.id, s.nombre, hastaMes))) };
  } catch (e) {
    console.error("[getReglaOchentaVeinte] failed:", e);
    return { ok: false, error: "No se pudo calcular la regla 80/20." };
  }
}

/** La regla 80/20 con Fonavi + Centro juntas (el mismo producto suma sus ventas). Solo dirección. */
export async function getReglaOchentaVeinteCafeterias(hastaMes: string): Promise<Res<{ data: OchentaVeinteSede }>> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  try {
    return { ok: true, data: await ochentaVeintePara(CAFETERIAS, NOMBRE_CAFETERIAS, hastaMes) };
  } catch (e) {
    console.error("[getReglaOchentaVeinteCafeterias] failed:", e);
    return { ok: false, error: "No se pudo calcular la regla 80/20 de las cafeterías." };
  }
}

async function ochentaVeintePara(bId: number, nombre: string, hastaMes: string): Promise<OchentaVeinteSede> {
  const lista = mesesAntes(hastaMes, 3);
  const fuera: { mes: string; motivo: string }[] = [];
  const datos = await Promise.all(lista.map(async (month) => {
    const { filas, desde, hasta } = await filasParaHistorial(bId, month, fuera);
    return { month, desde: desde ?? `${month}-01`, hasta: hasta ?? `${month}-01`, filas };
  }));
  const actual = datos[datos.length - 1];
  const panorama = actual.filas.length > 0 && actual.desde && actual.hasta ? armarPanorama(actual.filas, actual.desde, actual.hasta) : null;
  const tri = datos.some((d) => d.filas.length > 0) ? armarTrimestral(datos) : null;
  return {
    businessId: bId,
    sede: nombre,
    mes: panorama ? reglaOchentaVeinte(panorama.carta) : null,
    tresMeses: tri ? reglaOchentaVeinte(tri.productosTodos) : null,
    meses: lista,
  };
}

/* ─────────────────── Cruce de las dos fuentes ─────────────────── */

export type CruceFuentes = {
  businessId: number;
  sede: string;
  month: string;
  /** Lo que subió cada uno en ese mes (null = no subió nada). */
  sede_: { ventas: number; desde: string; hasta: string; cargadoEl: string } | null;
  direccion: { ventas: number; desde: string; hasta: string; cargadoEl: string } | null;
  /** Diferencia entre las dos cargas cuando cubren el mismo rango. */
  diferencia: number | null;
  aviso: string | null;
};

/** ¿Coinciden la carga del administrador y la de dirección? (doble check). */
export async function getCruceFuentes(month: string): Promise<Res<{ sedes: CruceFuentes[] }>> {
  if (!mesValido(month)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  try {
    const filas = (await sql`
      SELECT business_id, origen, MIN(period_start)::text AS desde, MAX(period_end)::text AS hasta,
             SUM(revenue)::float AS ventas, MAX(imported_at)::text AS cargado
      FROM product_period_sales WHERE month = ${month} AND business_id IN (1,2,3)
      GROUP BY 1, 2
    `) as unknown as { business_id: number; origen: string; desde: string; hasta: string; ventas: number; cargado: string }[];
    const sedes = SEDES.map((s) => {
      const de = (o: string) => {
        const f = filas.find((x) => x.business_id === s.id && x.origen === o);
        return f ? { ventas: Math.round(f.ventas * 100) / 100, desde: f.desde, hasta: f.hasta, cargadoEl: f.cargado } : null;
      };
      const carSede = de("sede");
      const carDir = de("direccion");
      let diferencia: number | null = null;
      let aviso: string | null = null;
      if (carSede && carDir) {
        diferencia = Math.round((carDir.ventas - carSede.ventas) * 100) / 100;
        const mismoRango = carSede.desde === carDir.desde && carSede.hasta === carDir.hasta;
        if (mismoRango && Math.abs(diferencia) >= 1) {
          aviso = `Las dos cargas cubren ${carSede.desde} → ${carSede.hasta} y difieren en S/${Math.abs(diferencia).toFixed(2)}: la de la sede trae ${diferencia > 0 ? "menos" : "más"}.`;
        } else if (!mismoRango) {
          aviso = `Cubren rangos distintos: la sede ${carSede.desde} → ${carSede.hasta}, dirección ${carDir.desde} → ${carDir.hasta}. Manda la de dirección.`;
        }
      } else if (!carSede && carDir) {
        aviso = "Solo hay carga de dirección: la sede no subió su reporte este mes.";
      } else if (carSede && !carDir) {
        aviso = null;
      }
      return { businessId: s.id, sede: s.nombre, month, sede_: carSede, direccion: carDir, diferencia, aviso };
    });
    return { ok: true, sedes };
  } catch (e) {
    console.error("[getCruceFuentes] failed:", e);
    return { ok: false, error: "No se pudo cruzar las fuentes." };
  }
}

/* ───────────── Versión corta para el panel del administrador ───────────── */

export type TrimestreSede = {
  sede: string;
  meses: { month: string; ventas: number; unidades: number; incompleto: boolean; sospechoso: boolean }[];
  familias: { familia: string; porMes: { month: string; ventas: number }[]; ventas: number; pct: number; variacionPct: number | null }[];
  top: { nombre: string; familia: string; unidades: number; ingresos: number; pctTrimestre: number }[];
  suben: { nombre: string; variacionPct: number | null; ingresos: number }[];
  bajan: { nombre: string; variacionPct: number | null; ingresos: number }[];
  ventas: number;
};

/**
 * Lo mismo que el trimestral, recortado para el administrador: sus meses, sus
 * familias, su top 10 y qué subió o cayó. Sin clase ABC, sin recomendaciones
 * de carta y sin comparación con otras sedes — eso es conversación de
 * dirección (decisión de Jahnn, 22-sep-2026).
 */
export async function getTrimestreSede(hastaMes: string): Promise<Res<{ data: TrimestreSede | null }>> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (!role) return { ok: false, error: "Sin acceso." };
  const bId = await activeBusinessId();
  if (role.kind === "admin" && role.sede !== bId) return { ok: false, error: "Sin acceso a esta sede." };
  if (role.kind !== "admin" && role.kind !== "full") return { ok: false, error: "Sin acceso." };
  try {
    const lista = mesesAntes(hastaMes, 3);
    const datos = await Promise.all(lista.map(async (month) => {
      const { filas, desde, hasta } = await filasDelMes(bId, month);
      return { month, desde: desde ?? `${month}-01`, hasta: hasta ?? `${month}-01`, filas };
    }));
    if (!datos.some((d) => d.filas.length > 0)) return { ok: true, data: null };
    const t = armarTrimestral(datos);
    const conVar = t.productosTodos.filter((p) => p.variacionPct !== null && p.ingresos >= 100);
    return {
      ok: true,
      data: {
        sede: SEDES.find((s) => s.id === bId)?.nombre ?? `Sede ${bId}`,
        ventas: t.ventas,
        meses: t.meses.map((m) => ({ month: m.month, ventas: m.ventas, unidades: m.unidades, incompleto: m.incompleto, sospechoso: m.sospechoso })),
        familias: t.familias.map((f) => ({ familia: f.familia as string, porMes: f.porMes.map((x) => ({ month: x.month, ventas: x.ventas })), ventas: f.ventas, pct: f.pct, variacionPct: f.variacionPct })),
        top: t.top.map((p) => ({ nombre: p.nombre, familia: p.familia as string, unidades: p.unidades, ingresos: p.ingresos, pctTrimestre: p.pctTrimestre })),
        suben: conVar.filter((p) => (p.variacionPct ?? 0) >= 15).sort((a, b) => (b.variacionPct ?? 0) - (a.variacionPct ?? 0)).slice(0, 5)
          .map((p) => ({ nombre: p.nombre, variacionPct: p.variacionPct, ingresos: p.ingresos })),
        bajan: conVar.filter((p) => (p.variacionPct ?? 0) <= -15).sort((a, b) => (a.variacionPct ?? 0) - (b.variacionPct ?? 0)).slice(0, 5)
          .map((p) => ({ nombre: p.nombre, variacionPct: p.variacionPct, ingresos: p.ingresos })),
      },
    };
  } catch (e) {
    console.error("[getTrimestreSede] failed:", e);
    return { ok: false, error: "No se pudo armar el resumen del trimestre." };
  }
}

/* ─────────────── Qué hay cargado (la grilla de Grupo) ─────────────── */

/**
 * Los períodos cargados de las tres sedes en los últimos `meses` meses, con
 * quién los subió. La grilla y el aviso de "qué hará este archivo" salen de
 * acá (ver lib/productos/cobertura-rotacion.ts).
 */
export async function getCoberturaRotacion(meses = 6): Promise<Res<{
  hoy: string; meses: string[]; periodos: PeriodoCargado[];
  /** Reporte de ventas de Byte por sede y mes (lo subido por la sede o por dirección), y las listas de menor rotación (para saber cuál de los 3 reportes falta). */
  ventas: VentasDelMes[]; menor: { businessId: number; desde: string; hasta: string }[];
}>> {
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const lista = mesesAntes(hoy.slice(0, 7), Math.min(12, Math.max(1, meses)));
  try {
    const filas = (await sql`
      SELECT business_id, month, origen, period_start::text AS desde, period_end::text AS hasta,
             SUM(revenue)::float AS ventas,
             (MAX(imported_at) AT TIME ZONE 'America/Lima')::date::text AS cargado
      FROM product_period_sales
      WHERE business_id IN (1, 2, 3) AND month = ANY(${lista}::text[])
      GROUP BY 1, 2, 3, 4, 5
      ORDER BY 1, 2, 4
    `) as unknown as { business_id: number; month: string; origen: string; desde: string; hasta: string; ventas: number; cargado: string | null }[];
    const [ventas, menor] = await Promise.all([
      // Desde el 10-oct-2026 la venta del mes la sube la sede: vale el archivo de Byte de
      // cualquiera de los dos (vista byte_ventas_efectiva), nunca lo tecleado a mano.
      (sql`
        SELECT business_id, to_char(date, 'YYYY-MM') AS month, MIN(date)::text AS desde, MAX(date)::text AS hasta, COUNT(*)::int AS dias,
               ROUND(SUM(total)::numeric, 2)::float AS total
        FROM byte_ventas_efectiva WHERE business_id IN (1, 2, 3) AND source = 'import' GROUP BY 1, 2
      ` as unknown as Promise<{ business_id: number; month: string; desde: string; hasta: string; dias: number; total: number }[]>).catch(() => []),
      (sql`SELECT business_id, desde::text AS desde, hasta::text AS hasta FROM productos_menor_rotacion GROUP BY 1, 2, 3` as unknown as Promise<{ business_id: number; desde: string; hasta: string }[]>).catch(() => []),
    ]);
    return {
      ok: true,
      hoy,
      meses: lista,
      ventas: ventas.map((v) => ({ businessId: v.business_id, month: v.month, desde: v.desde, hasta: v.hasta, dias: v.dias, total: v.total })),
      menor: menor.map((m) => ({ businessId: m.business_id, desde: m.desde, hasta: m.hasta })),
      periodos: filas.map((f) => ({
        businessId: f.business_id, month: f.month, origen: f.origen === "direccion" ? "direccion" : "sede",
        desde: f.desde, hasta: f.hasta, ventas: Math.round(f.ventas * 100) / 100, cargadoEl: f.cargado,
      })),
    };
  } catch (e) {
    console.error("[getCoberturaRotacion] failed:", e);
    return { ok: false, error: "No se pudo leer qué está cargado." };
  }
}

/* ─────────────────── Candidatos a reemplazo ─────────────────── */

export type CandidatosReemplazo = ResultadoCandidatos & {
  /** Hasta qué día llega lo cargado de cada cafetería en el último mes. */
  hasta: { sede: string; hasta: string | null }[];
  /** Lista de costos de carta (para vincular a mano lo que no enlaza solo). */
  carta: { ref: string; nombre: string; costo: number; precio: number | null }[];
};

/**
 * Qué productos de la carta de Fonavi y Centro conviene reemplazar (motor en
 * lib/productos/candidatos.ts). Últimos 6 meses hasta `hastaMes`; decide con
 * los 3 más recientes. Solo dirección.
 */
/** El cálculo de los candidatos, sin chequear permisos (lo hacen las actions que lo usan). */
async function calcularCandidatos(hastaMes: string): Promise<{ r: ResultadoCandidatos; hasta: CandidatosReemplazo["hasta"]; costos: CostoCarta[]; vinculos: Map<string, string>; hoy: string }> {
  // Desde abril (el primer mes con reportes de dirección), entre 6 y 12 meses: la decisión sigue
  // tomándose con los 3 más recientes, pero la tendencia y la matriz usan toda la historia.
  const [yh, mh] = hastaMes.split("-").map(Number), [y0, m0] = PRIMER_MES_PRODUCTOS.split("-").map(Number);
  const lista = mesesAntes(hastaMes, Math.min(12, Math.max(6, (yh - y0) * 12 + (mh - m0) + 1)));
  const cafeterias = SEDES.filter((s) => s.id === 2 || s.id === 3);
  const [costos, vinculos, acompanamientos, archivos, decisiones, planes, lanzamientos] = await Promise.all([
    // Con el costo de las recetas de hoy (10-dic-2026): lo creado en el sistema (tortas CF-S00x) tiene costo 0
    // en la carta guardada y salía «deja S/ 85 por venta»; su costo real sale de su receta de cafetería.
    leerCartaConCostos(sql).then((x) => x.costos),
    (sql`SELECT clave, ref FROM carta_vinculos` as unknown as Promise<{ clave: string; ref: string }[]>).catch(() => []),
    (sql`SELECT DISTINCT regexp_replace(name, '\\s*\\((Fonavi|Centro)\\)\\s*$', '') AS name FROM products WHERE es_acompanamiento = true` as unknown as Promise<{ name: string }[]>).catch(() => []),
    (sql`
      SELECT clave, nombre, motivo, archivado_por AS "archivadoPor",
             to_char(archivado_el AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS "archivadoEl",
             reemplazo, venta_dia_al_archivar::float AS "ventaDiaAlArchivar"
      FROM productos_archivados WHERE clave NOT LIKE 'atelier:%' AND clave NOT LIKE 'carta:%'
    ` as unknown as Promise<Archivado[]>).catch(() =>
      // Antes de la migración de decisiones: sin las columnas nuevas.
      (sql`
        SELECT clave, nombre, motivo, archivado_por AS "archivadoPor",
               to_char(archivado_el AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS "archivadoEl"
        FROM productos_archivados WHERE clave NOT LIKE 'atelier:%' AND clave NOT LIKE 'carta:%'
      ` as unknown as Promise<Archivado[]>).catch(() => [] as Archivado[])),
    (sql`
      SELECT clave, nombre, tipo, motivo, fecha_salida::text AS "fechaSalida", reemplazo, hasta::text AS hasta,
             decidido_por AS "decididoPor"
      FROM decisiones_carta
    ` as unknown as Promise<Decision[]>).catch(() => [] as Decision[]),
    (sql`
      SELECT id, clave, nombre, business_id AS "businessId", sede, accion, detalle, inicio::text AS inicio,
             venta_dia_antes::float AS "ventaDiaAntes", creado_por AS "creadoPor"
      FROM planes_sede WHERE estado = 'activo'
    ` as unknown as Promise<PlanSede[]>).catch(() => [] as PlanSede[]),
    // Fecha exacta de lanzamiento de productos nuevos (antes de la migración: sin fechas, se estiman).
    (sql`SELECT clave, fecha::text AS fecha FROM productos_lanzamiento` as unknown as Promise<{ clave: string; fecha: string }[]>).catch(() => [] as { clave: string; fecha: string }[]),
  ]);
  const hasta: { sede: string; hasta: string | null }[] = [];
  const sedes: SedeCandidatos[] = await Promise.all(cafeterias.map(async (s) => {
    const datos = await Promise.all(lista.map(async (month) => {
      const { filas, desde, hasta: h } = await filasDelMes(s.id, month);
      return { month, desde: desde ?? `${month}-01`, hasta: h ?? `${month}-01`, filas };
    }));
    const trim = armarTrimestral(datos);
    hasta.push({ sede: s.nombre, hasta: [...datos].reverse().find((d) => d.filas.length > 0)?.hasta ?? null });
    let cortes: Corte[] = [];
    try {
      cortes = ((await sql`
        SELECT origen, month, period_start::text AS "periodStart", period_end::text AS "periodEnd", cargado_el::text AS "cargadoEl",
               product_name_raw AS nombre, units::float AS unidades, revenue::float AS ingresos
        FROM rotacion_cortes WHERE business_id = ${s.id} AND month = ANY(${lista}::text[])
      `) as unknown as Corte[]);
    } catch {
      cortes = []; // antes de la migración: sin semanas
    }
    return {
      businessId: s.id, sede: s.nombre, semanas: semanasDeCortes(cortes),
      meses: datos.map((d, i) => {
        const p = armarPanorama(d.filas, d.desde, d.hasta, 10);
        return {
          month: d.month, dias: d.filas.length > 0 ? p.dias : 0, sospechoso: trim.meses[i]?.sospechoso ?? false,
          carta: p.carta.map((c) => ({ nombre: c.nombre, familia: c.familia, unidades: c.unidades, ingresos: c.ingresos })),
        };
      }),
    };
  }));
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const mapaVinculos = new Map(vinculos.map((v) => [v.clave, v.ref]));
  const r0 = armarCandidatos(sedes, costos, mapaVinculos, acompanamientos.map((a) => a.name), archivos, decisiones, hoy, planes, new Map(lanzamientos.map((l) => [l.clave, l.fecha])));
  // De temporada (11-dic-2026): fuera de sus meses no se juzga (el Babka Navideño en enero no es «sacar»).
  const mes = mesLima();
  const fueraDeTemporada = (nombre: string) => {
    const t = enlazarCosto(nombre, costos, mapaVinculos, null)?.item.temporada;
    return !!t?.length && !t.includes(mes);
  };
  const r = { ...r0, candidatos: r0.candidatos.filter((c) => !fueraDeTemporada(c.nombre)), matriz: r0.matriz.filter((p) => !fueraDeTemporada(p.nombre)) };
  return { r, hasta, costos, vinculos: mapaVinculos, hoy };
}

/** Lo que la ficha única de producto muestra de la matriz de la carta (25-nov-2026). */
export type MenuDeProducto = {
  situacion: FichaProducto["situacion"];
  motivoFuera: string | null;
  cuadrante: Cuadrante | null;
  porQue: string | null;
  lectura: string | null;
  unidadesSemana: number;
  margenUnidad: number | null;
  gananciaMes: number | null;
  ventaMes: number | null;
  tendencia: string | null;
  porSede: { sede: string; unidadesSemana: number; ventaMes: number }[];
  /** null = no se encontró en las ventas de las cafeterías. */
  encontrado: boolean;
  /**
   * Lo mismo, mirado por sede (10-dic-2026: Fonavi no vende igual que Centro). "0" = las dos juntas; "2" Fonavi;
   * "3" Centro. Cada sede se compara contra SU carta. null = esa sede no lo vende.
   */
  vistas: Record<"0" | "2" | "3", VistaMenu | null>;
  /** Unidades por semana mes a mes y por sede, desde abril (el último puede ir a medias). */
  historial: { mes: string; completo: boolean; sedes: { businessId: number; sede: string; porSemana: number; unidades: number | null; venta: number | null }[] }[];
};

export type VistaMenu = Pick<MenuDeProducto, "situacion" | "motivoFuera" | "cuadrante" | "porQue" | "lectura" | "unidadesSemana" | "margenUnidad" | "gananciaMes" | "ventaMes" | "tendencia">;

function vistaDe(f: FichaProducto): VistaMenu {
  return {
    situacion: f.situacion, motivoFuera: f.motivoFuera, cuadrante: f.punto?.cuadrante ?? null, porQue: f.porQue, lectura: f.punto?.lectura ?? null,
    unidadesSemana: f.punto?.unidadesSemana ?? f.unidadesSemana, margenUnidad: f.punto?.margenUnidad ?? null,
    gananciaMes: f.punto?.gananciaMes ?? null, ventaMes: f.punto?.ventaMes ?? null,
    tendencia: f.punto ? TEXTO_TENDENCIA[f.punto.tendencia.clase].corto : null,
  };
}

/**
 * El lugar de un producto de la carta en la matriz (estrella, vaca, interrogante, perro), con el mismo cálculo
 * que Productos → Candidatos a reemplazo (desde abril hasta hoy). Se busca su nombre de Byte por el mismo enlace
 * que usa la matriz para ponerle costo. Solo lee.
 */
export async function getMenuDeProducto(cartaRef: string): Promise<Res<{ menu: MenuDeProducto }>> {
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  if (typeof cartaRef !== "string" || !cartaRef.trim()) return { ok: false, error: "Falta el producto." };
  try {
    const { r, costos, vinculos } = await calcularCandidatos(hoy7());
    const precioDe = (p: ProductoMatriz) => {
      const con = p.sedes.filter((s) => s.precio != null && s.precio > 0);
      return con.length > 0 ? con.reduce((a, s) => a + (s.precio ?? 0), 0) / con.length : null;
    };
    // Un producto, una fila: los nombres de Byte de cada sede que caen en la misma ref van juntos (10-dic-2026).
    const refDe = (p: ProductoMatriz) => enlazarCosto(p.nombre, costos, vinculos, precioDe(p))?.item.ref ?? null;
    const matriz = unirPorFicha(r.matriz, refDe);
    // Si aún quedan varios (un nombre viejo sin ventas, una promo), el que más vende.
    const total = (p: ProductoMatriz) => p.sedes.reduce((t, x) => t + x.unidadesSemana, 0);
    const prod = matriz.filter((p) => refDe(p) === cartaRef).reduce<ProductoMatriz | undefined>((a, b) => (!a || total(b) > total(a) ? b : a), undefined);
    const vacio: MenuDeProducto = { situacion: "fuera", motivoFuera: null, cuadrante: null, porQue: null, lectura: null, unidadesSemana: 0, margenUnidad: null, gananciaMes: null, ventaMes: null, tendencia: null, porSede: [], encontrado: false, vistas: { "0": null, "2": null, "3": null }, historial: [] };
    if (!prod) return { ok: true, menu: vacio };
    const f = fichaDeProducto(matriz, r.cartas, prod.clave);
    if (!f) return { ok: true, menu: vacio };
    // Una sede sola: la matriz con solo sus ventas y su carta (mismo cálculo, otra vara).
    const deSede = (id: number) => {
      if (!prod.sedes.some((x) => x.businessId === id)) return null;
      const soloSede = matriz.map((p) => ({ ...p, sedes: p.sedes.filter((x) => x.businessId === id) })).filter((p) => p.sedes.length > 0);
      const fs = fichaDeProducto(soloSede, r.cartas.filter((c) => c.businessId === id), prod.clave);
      return fs ? vistaDe(fs) : null;
    };
    const meses = [...new Set(prod.sedes.flatMap((x) => x.serie.map((p) => p.month)))].sort();
    const historial = meses.map((mes) => ({
      mes,
      completo: prod.sedes.every((x) => x.serie.find((p) => p.month === mes)?.completo ?? true),
      sedes: prod.sedes.map((x) => {
        const pt = x.serie.find((p) => p.month === mes);
        const [y, m] = mes.split("-").map(Number);
        // Unidades y venta del mes (como las da Byte): solo en meses cerrados.
        return { businessId: x.businessId, sede: x.sede, porSemana: Math.round((pt?.porDia ?? 0) * 7 * 10) / 10,
          unidades: pt?.completo ? (pt.unidades ?? Math.round((pt.porDia ?? 0) * new Date(Date.UTC(y, m, 0)).getUTCDate())) : null,
          venta: pt?.completo && pt.ingresos != null ? Math.round(pt.ingresos * 100) / 100 : null };
      }),
    }));
    return {
      ok: true,
      menu: {
        ...vistaDe(f),
        porSede: f.porSede.map((s) => ({ sede: s.sede, unidadesSemana: s.unidadesSemana, ventaMes: s.ventaMes })),
        encontrado: true,
        vistas: { "0": vistaDe(f), "2": deSede(2), "3": deSede(3) },
        historial,
      },
    };
  } catch (e) {
    console.error("[getMenuDeProducto]", e);
    return { ok: false, error: "No se pudo ubicar el producto en la matriz." };
  }
}

const hoy7 = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 7);

/**
 * La matriz de TODA la carta de una vez, por ref de la carta (pantalla «La carta», 10-dic-2026). Mismo cálculo y
 * mismo enlace Byte → carta que getMenuDeProducto, sin repetirlo producto por producto. Si dos nombres de Byte
 * caen en el mismo producto, queda el que más se vende. Solo lee.
 */
export async function getMenuDeCarta(sedeId: number | null = null): Promise<Res<{ menus: Record<string, MenuCarta> }>> {
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  if (sedeId !== null && sedeId !== 2 && sedeId !== 3) return { ok: false, error: "Sede no válida." };
  try {
    const base = await baseMenuDeCarta();
    return { ok: true, menus: menusDeCarta(base, sedeId) };
  } catch (e) {
    console.error("[getMenuDeCarta]", e);
    return { ok: false, error: "No se pudieron leer las ventas de la carta." };
  }
}

/**
 * Las tres vistas de La carta con UNA sola lectura (pestaña «Nueva carta», 15-dic-2026): Fonavi + Centro juntas
 * (para la sugerencia de precio, la misma de la carta) y cada sede (para las ventas y el EBITDA de cada una).
 * Así no se lee tres veces la historia (Neon en el plan gratis).
 */
export async function getMenusDeCartaPorSede(): Promise<Res<{ juntas: Record<string, MenuCarta>; fonavi: Record<string, MenuCarta>; centro: Record<string, MenuCarta> }>> {
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  try {
    const base = await baseMenuDeCarta();
    return { ok: true, juntas: menusDeCarta(base, null), fonavi: menusDeCarta(base, 2), centro: menusDeCarta(base, 3) };
  } catch (e) {
    console.error("[getMenusDeCartaPorSede]", e);
    return { ok: false, error: "No se pudieron leer las ventas de la carta." };
  }
}

type BaseMenuCarta = { r: ResultadoCandidatos; costos: CostoCarta[]; vinculos: Map<string, string>; matriz: ProductoMatriz[] };

async function baseMenuDeCarta(): Promise<BaseMenuCarta> {
  const { r, costos, vinculos } = await calcularCandidatos(hoy7());
  const precioMedio = (p: ProductoMatriz) => {
    const con = p.sedes.filter((s) => s.precio != null && s.precio > 0);
    return con.length > 0 ? con.reduce((a, s) => a + (s.precio ?? 0), 0) / con.length : null;
  };
  // Un producto, una fila (como en la ficha): los nombres de cada sede que caen en la misma ref van juntos.
  const matriz = unirPorFicha(r.matriz, (p) => enlazarCosto(p.nombre, costos, vinculos, precioMedio(p))?.item.ref ?? null);
  return { r, costos, vinculos, matriz };
}

function menusDeCarta({ r, costos, vinculos, matriz }: BaseMenuCarta, sedeId: number | null): Record<string, MenuCarta> {
  // Fonavi + Centro juntas (null) o una sola: la matriz compara contra la carta de esa sede.
  const todo = armarMatriz(matriz, r.cartas, { sedeId, familia: null });
  const puntos = new Map(todo.puntos.map((p) => [p.clave, p]));
  const prueba = new Set(todo.enPrueba.map((p) => p.clave));
  const sinCosto = new Set(todo.sinCosto.map((p) => p.clave));
  const menus: Record<string, MenuCarta> = {};
  for (const p of matriz) {
    const con = p.sedes.filter((s) => s.precio != null && s.precio > 0);
    const precio = con.length > 0 ? con.reduce((a, s) => a + (s.precio ?? 0), 0) / con.length : null;
    const ref = enlazarCosto(p.nombre, costos, vinculos, precio)?.item.ref;
    if (!ref) continue;
    const sedes = p.sedes.filter((s) => sedeId === null || s.businessId === sedeId);
    if (sedes.length === 0) continue;
    const pt = puntos.get(p.clave);
    const unidadesSemana = Math.round((pt?.unidadesSemana ?? sedes.reduce((t, s) => t + s.unidadesSemana, 0)) * 100) / 100;
    const m: MenuCarta = {
      situacion: pt ? "ubicado" : prueba.has(p.clave) ? "prueba" : sinCosto.has(p.clave) ? "sin-costo" : "fuera",
      cuadrante: pt?.cuadrante ?? null, unidadesSemana,
      gananciaMes: pt ? pt.gananciaMes : null, ventaMes: pt ? pt.ventaMes : null,
      tendencia: pt ? TEXTO_TENDENCIA[pt.tendencia.clase].corto : null,
    };
    const ya = menus[ref];
    // Lo que se juzga gana a lo que no; entre iguales, el que más se vende.
    const peso = (x: MenuCarta) => (x.situacion === "fuera" ? 0 : 1) * 1e6 + x.unidadesSemana;
    if (!ya || peso(m) > peso(ya)) menus[ref] = m;
  }
  return menus;
}

export async function getCandidatosReemplazo(hastaMes: string): Promise<Res<{ data: CandidatosReemplazo }>> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  try {
    const { r, hasta, costos, hoy } = await calcularCandidatos(hastaMes);
    await seguirPreparar(r.candidatos, hoy);
    return {
      ok: true,
      data: { ...r, hasta, carta: costos.filter((c) => c.precio !== null).map((c) => ({ ref: c.ref, nombre: c.nombre, costo: c.costo, precio: c.precio })).sort((a, b) => a.nombre.localeCompare(b.nombre)) },
    };
  } catch (e) {
    console.error("[getCandidatosReemplazo] failed:", e);
    return { ok: false, error: "No se pudieron armar los candidatos a reemplazo." };
  }
}

/**
 * «Qué sacar» de Atelier (B2B): la demanda de cada producto junta lo que piden las cafeterías (Y-) y los clientes
 * externos (P-). Lee SIEMPRE de las filas crudas de Atelier (con prefijo), nunca de product_month_sales. Solo dirección.
 */
export async function getAtelierQueSacar(hastaMes: string): Promise<Res<{ data: ResultadoAtelier }>> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  try {
    const [yh, mh] = hastaMes.split("-").map(Number), [y0, m0] = PRIMER_MES_PRODUCTOS.split("-").map(Number);
    const lista = mesesAntes(hastaMes, Math.min(12, Math.max(6, (yh - y0) * 12 + (mh - m0) + 1)));
    const [costos, vinculos, catalogoAtelier, archivos] = await Promise.all([
      leerCarta(sql),
      (sql`SELECT clave, ref FROM carta_vinculos` as unknown as Promise<{ clave: string; ref: string }[]>).catch(() => []),
      leerCatalogo(sql, 1).then((c) => c.efectivo).catch(() => []),
      (sql`
        SELECT clave, nombre, archivado_por AS "archivadoPor", to_char(archivado_el AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS "archivadoEl"
        FROM productos_archivados WHERE clave LIKE ${CLAVE_ATELIER + "%"}
      ` as unknown as Promise<{ clave: string; nombre: string; archivadoPor: string | null; archivadoEl: string }[]>).catch(() => []),
    ]);
    // Lo que cuesta producir en insumos (no el precio interno al que Atelier se lo vende a la cafetería).
    const insumosAtelier = new Map(catalogoAtelier.map((i) => [i.reemplaza ?? i.ref, i.costo]));
    for (const c of costos) c.costoInsumos = c.ref.startsWith("AT-") ? (insumosAtelier.get(c.ref) ?? null) : c.costo;
    const datos = await Promise.all(lista.map(async (month) => {
      const { filas, desde, hasta } = await filasDelMes(ATELIER, month);
      return { month, desde: desde ?? `${month}-01`, hasta: hasta ?? `${month}-01`, filas };
    }));
    const trim = armarTrimestral(datos);
    const meses = datos.map((d, i) => ({
      month: d.month,
      dias: d.filas.length > 0 ? armarPanorama(d.filas, d.desde, d.hasta, 10).dias : 0,
      sospechoso: trim.meses[i]?.sospechoso ?? false,
      filas: d.filas,
    }));
    const r = armarAtelier(meses, costos, new Map(vinculos.map((v) => [v.clave, v.ref])));
    return { ok: true, data: aplicarArchivoAtelier(r, archivos) };
  } catch (e) {
    console.error("[getAtelierQueSacar] failed:", e);
    return { ok: false, error: "No se pudo armar el análisis de Atelier." };
  }
}

/**
 * Qué fechas cubren los reportes de productos que hay cargados, por sede:
 * mayor rotación (ventas por producto) y menor rotación. Solo dirección.
 */
export type DatosCargadosSede = { businessId: number; sede: string; mayor: Cobertura; menor: Cobertura };
export async function getDatosCargadosProductos(): Promise<Res<{ hoy: string; sedes: DatosCargadosSede[] }>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  try {
    const [mayor, menor] = await Promise.all([
      sql`SELECT business_id, period_start::text AS desde, period_end::text AS hasta FROM product_period_sales WHERE business_id IN (1, 2, 3) GROUP BY 1, 2, 3` as unknown as Promise<{ business_id: number; desde: string; hasta: string }[]>,
      (sql`SELECT business_id, desde::text AS desde, hasta::text AS hasta FROM productos_menor_rotacion GROUP BY 1, 2, 3` as unknown as Promise<{ business_id: number; desde: string; hasta: string }[]>).catch(() => []),
    ]);
    return {
      ok: true, hoy,
      sedes: SEDES.map((s) => ({
        businessId: s.id, sede: s.nombre,
        mayor: coberturaDeRangos(mayor.filter((r) => r.business_id === s.id)),
        menor: coberturaDeRangos(menor.filter((r) => r.business_id === s.id)),
      })),
    };
  } catch (e) {
    console.error("[getDatosCargadosProductos] failed:", e);
    return { ok: false, error: "No se pudo leer qué reportes hay cargados." };
  }
}

/**
 * ¿Dónde ganamos plata? Precio, costo, margen y lo que deja cada producto de la
 * carta de una cafetería en el mes (motor: lib/productos/rentabilidad.ts).
 * Solo dirección. null = la sede no tiene reporte de rotación de ese mes.
 */
/**
 * La lista de costos de la carta (Excel de pricing) con su costo de INSUMOS y los vínculos Byte → Excel.
 * Food cost real: lo de Atelier (AT-) al costo de Atelier; lo que se prepara en la cafetería (CF-, MN-), a su costo.
 */
async function costosDeCarta(): Promise<{ costos: CostoCarta[]; vinculos: Map<string, string> }> {
  return leerCartaConCostos(sql);
}

/**
 * Prueba de precios (fase 2 de «¿Qué precios subir?», 17-nov-2026): las semanas de Fonavi y Centro de los
 * últimos 6 meses (cargas semanales del reporte de Byte) y el costo de insumos de cada producto. El motor
 * (lib/productos/prueba-precios.ts) detecta solo las subidas y las mide contra la otra sede. Solo lectura.
 */
export async function getPruebaPrecios(hastaMes: string): Promise<Res<{ data: ResultadoPrueba }>> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  if (!puedeLeerDireccion(await getSessionRole())) return { ok: false, error: "Solo dirección." };
  const lista = mesesAntes(hastaMes, 6);
  try {
    const [cortes, { costos, vinculos }] = await Promise.all([
      (sql`SELECT business_id AS "sedeId", origen, month, period_start::text AS "periodStart", period_end::text AS "periodEnd", cargado_el::text AS "cargadoEl",
                  product_name_raw AS nombre, units::float AS unidades, revenue::float AS ingresos
           FROM rotacion_cortes WHERE business_id IN (2, 3) AND month = ANY(${lista}::text[])` as unknown as Promise<(Corte & { sedeId: number })[]>).catch(() => []),
      costosDeCarta(),
    ]);
    const sedes = SEDES.filter((s) => s.id === 2 || s.id === 3);
    const semanas: SemanaSede[] = sedes.flatMap((s) => semanasDeCortes(cortes.filter((c) => c.sedeId === s.id), 40).map((w) => ({ ...w, sedeId: s.id })));
    // Costo de insumos de cada producto vendido, con el mismo enlace que «¿Dónde ganamos plata?».
    const costoPorClave = new Map<string, number>();
    for (const w of semanas) for (const p of w.productos) {
      const k = claveByte(p.nombre) || p.nombre;
      if (costoPorClave.has(k) || p.unidades <= 0) continue;
      const c = enlazarCosto(p.nombre, costos, vinculos, p.ingresos / p.unidades)?.item.costoInsumos;
      if (c != null && c > 0) costoPorClave.set(k, c);
    }
    return { ok: true, data: medirPruebas({ semanas, sedes, costos: costoPorClave }) };
  } catch (e) {
    console.error("[getPruebaPrecios] failed:", e);
    return { ok: false, error: "No se pudo medir la prueba de precios." };
  }
}

/**
 * ¿Cuándo subir? (fase 3, 17-nov-2026): ventas y costos (las seis cifras, la misma cifra «Costos» del
 * Dashboard) de cada mes CERRADO de Fonavi y Centro desde que hay reportes de productos. Solo lectura.
 */
export async function getCostosPorMes(): Promise<Res<{ hoy: string; sedes: { businessId: number; sede: string; meses: MesCostos[] }[] }>> {
  if (!puedeLeerDireccion(await getSessionRole())) return { ok: false, error: "Solo dirección." };
  const hoy = hoyLima();
  const meses: string[] = [];
  for (let m = PRIMER_MES_PRODUCTOS; m < hoy.slice(0, 7); ) {
    meses.push(m);
    const [y, mm] = m.split("-").map(Number);
    m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
  }
  try {
    const sedes = await Promise.all(SEDES.filter((s) => s.id === 2 || s.id === 3).map(async (s) => {
      const cifras = await Promise.all(meses.map((m) => cifrasDeSedeEnMes(sql as never, s.id, s.nombre, m, hoy)));
      return {
        businessId: s.id, sede: s.nombre,
        meses: cifras.filter((c) => c.mesCompleto && (c.ventas ?? 0) > 0).map((c) => ({ mes: c.mes, ventas: c.ventas ?? 0, costos: c.costos })),
      };
    }));
    return { ok: true, hoy, sedes };
  } catch (e) {
    console.error("[getCostosPorMes] failed:", e);
    return { ok: false, error: "No se pudieron leer los costos por mes." };
  }
}

/**
 * Historial de precios de compra de los insumos (mejora C, 18-nov-2026): las fotos que se guardan al subir
 * el Excel de pricing, comparadas (lib/productos/insumos-precios.ts). Solo lectura.
 */
export async function getHistorialInsumos(): Promise<Res<{ data: HistorialPrecios }>> {
  if (!puedeLeerDireccion(await getSessionRole())) return { ok: false, error: "Solo dirección." };
  try {
    const fotos = (await sql`
      SELECT fecha::text AS fecha, origen, sku, nombre, unidad, precio::float AS precio FROM insumos_precios
      WHERE fecha >= (CURRENT_DATE - INTERVAL '400 days')`) as unknown as FotoPrecio[];
    return { ok: true, data: historialDePrecios(fotos) };
  } catch (e) {
    console.error("[getHistorialInsumos] failed:", e);
    return { ok: true, data: { fechas: [], cambios: [] } };
  }
}

export async function getRentabilidadProductos(mes: string, businessId: number): Promise<Res<{ data: RentabilidadSede | null }>> {
  if (!mesValido(mes)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  if (!puedeLeerDireccion(role)) return { ok: false, error: "Solo dirección." };
  const sede = businessId === CAFETERIAS ? { id: CAFETERIAS, nombre: NOMBRE_CAFETERIAS } : SEDES.find((s) => s.id === businessId && (s.id === 2 || s.id === 3));
  if (!sede) return { ok: false, error: "Solo Fonavi y Centro tienen carta con precio al público." };
  try {
    const [{ costos, vinculos }, mesDatos] = await Promise.all([costosDeCarta(), filasPara(sede.id, mes)]);
    if (mesDatos.filas.length === 0 || !mesDatos.desde || !mesDatos.hasta) return { ok: true, data: null };
    const p = armarPanorama(mesDatos.filas, mesDatos.desde, mesDatos.hasta);
    return {
      ok: true,
      data: rentabilidadDeSede({
        businessId: sede.id, sede: sede.nombre, mes, desde: mesDatos.desde, hasta: mesDatos.hasta, dias: p.dias,
        carta: p.carta.map((c) => ({ nombre: c.nombre, familia: c.familia, unidades: c.unidades, ingresos: c.ingresos })),
        costos, vinculos,
      }),
    };
  } catch (e) {
    console.error("[getRentabilidadProductos] failed:", e);
    return { ok: false, error: "No se pudo calcular la rentabilidad por producto." };
  }
}

/** "Este producto de Byte es este del Excel" (o quitar el vínculo con ref = null). */
export async function vincularCostoCarta(nombreByte: string, ref: string | null): Promise<Res<object>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const clave = claveByte(nombreByte ?? "");
  if (!clave) return { ok: false, error: "Producto inválido." };
  try {
    if (ref === null) {
      await sql`DELETE FROM carta_vinculos WHERE clave = ${clave}`;
    } else {
      const existe = (await leerCarta(sql)).some((c) => c.ref === ref);
      if (!existe) return { ok: false, error: "Ese producto ya no está en la lista de costos." };
      await sql`
        INSERT INTO carta_vinculos (clave, nombre_byte, ref, actualizado_por)
        VALUES (${clave}, ${nombreByte}, ${ref}, ${role.quien})
        ON CONFLICT (clave) DO UPDATE SET ref = EXCLUDED.ref, nombre_byte = EXCLUDED.nombre_byte,
          actualizado_por = EXCLUDED.actualizado_por, actualizado_el = NOW()`;
    }
    return { ok: true };
  } catch (e) {
    console.error("[vincularCostoCarta] failed:", e);
    return { ok: false, error: "No se pudo guardar el vínculo." };
  }
}

/**
 * Archiva productos de "Candidatos a reemplazo" (Jahnn confirmó que ya no se
 * venden o que ya los sacó de carta). Dejan de aparecer; si vuelven a
 * venderse en un mes posterior, reaparecen marcados.
 */
export async function archivarProductos(items: {
  nombre: string;
  motivo: MotivoArchivo;
  /** Con qué se reemplaza (viene de la salida programada). */
  reemplazo?: string | null;
  /** Lo que vendía por día entre las sedes, para comparar después con el reemplazo. */
  ventaDia?: number | null;
  /** De «Qué sacar → Atelier»: se guarda aparte, para no esconderlo en las cafeterías. */
  atelier?: boolean;
  /** De La carta: el producto mismo (su ref), no un nombre de Byte (lib/productos/carta-archivo.ts). */
  cartaRef?: string;
}[]): Promise<Res<{ archivados: number }>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const validos = (Array.isArray(items) ? items : [])
    .filter((i) => i?.nombre?.trim() && (i.motivo === "ya-no-se-vende" || i.motivo === "sacado-de-carta"))
    .map((i) => ({
      clave: i.cartaRef !== undefined ? claveCarta(i.cartaRef) ?? "" : claveByte(i.nombre) ? (i.atelier === true ? CLAVE_ATELIER : "") + claveByte(i.nombre) : "", nombre: i.nombre.trim(), motivo: i.motivo,
      reemplazo: typeof i.reemplazo === "string" && i.reemplazo.trim() ? i.reemplazo.trim().slice(0, 120) : null,
      ventaDia: typeof i.ventaDia === "number" && Number.isFinite(i.ventaDia) ? i.ventaDia : null,
    }))
    .filter((i) => i.clave)
    .slice(0, 500);
  if (validos.length === 0) return { ok: false, error: "No hay productos para archivar." };
  try {
    await sql.transaction([
      sql`
        INSERT INTO productos_archivados (clave, nombre, motivo, archivado_por, reemplazo, venta_dia_al_archivar)
        SELECT t.clave, t.nombre, t.motivo, ${role.quien}, t.reemplazo, t.venta
        FROM unnest(${validos.map((v) => v.clave)}::text[], ${validos.map((v) => v.nombre)}::text[], ${validos.map((v) => v.motivo)}::text[],
                    ${validos.map((v) => v.reemplazo)}::text[], ${validos.map((v) => v.ventaDia)}::numeric[])
          AS t(clave, nombre, motivo, reemplazo, venta)
        ON CONFLICT (clave) DO UPDATE SET motivo = EXCLUDED.motivo, archivado_por = EXCLUDED.archivado_por, archivado_el = NOW(),
          reemplazo = EXCLUDED.reemplazo, venta_dia_al_archivar = EXCLUDED.venta_dia_al_archivar`,
      // Archivado, su salida programada ya se cumplió: la decisión se cierra.
      sql`DELETE FROM decisiones_carta WHERE clave = ANY(${validos.map((v) => v.clave)}::text[])`,
    ]);
    return { ok: true, archivados: validos.length };
  } catch (e) {
    console.error("[archivarProductos] failed:", e);
    return { ok: false, error: "No se pudieron archivar." };
  }
}

/**
 * Anota la fecha exacta en que un producto salió a la venta (pedido de Jahnn, 5-oct-2026).
 * Con ella, los 90 días de prueba y la señal desde los 14 días se cuentan exactos, no estimados.
 * Una fecha por producto (la carta de Fonavi y Centro es la misma). Solo dirección.
 */
export async function guardarLanzamiento(input: { nombre: string; fecha: string }): Promise<Res<object>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const clave = claveByte(input?.nombre ?? "");
  if (!clave) return { ok: false, error: "Producto inválido." };
  const fecha = input?.fecha ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(`${fecha}T12:00:00Z`)) || new Date(`${fecha}T12:00:00Z`).toISOString().slice(0, 10) !== fecha) {
    return { ok: false, error: "Elige una fecha válida." };
  }
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  if (fecha > hoy) return { ok: false, error: "La fecha de lanzamiento no puede ser futura." };
  if (fecha < "2024-01-01") return { ok: false, error: "Esa fecha es muy antigua para un producto nuevo." };
  try {
    await sql`
      INSERT INTO productos_lanzamiento (clave, nombre, fecha, registrado_por)
      VALUES (${clave}, ${input.nombre.trim()}, ${fecha}, ${role.quien})
      ON CONFLICT (clave) DO UPDATE SET fecha = EXCLUDED.fecha, nombre = EXCLUDED.nombre, registrado_por = EXCLUDED.registrado_por, registrado_el = NOW()`;
    return { ok: true };
  } catch (e) {
    console.error("[guardarLanzamiento] failed:", e);
    return { ok: false, error: "No se pudo guardar la fecha." };
  }
}

/** Quita la fecha anotada: el producto vuelve a estimarse por los reportes. */
export async function quitarLanzamiento(nombre: string): Promise<Res<object>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const clave = claveByte(nombre ?? "");
  if (!clave) return { ok: false, error: "Producto inválido." };
  try {
    await sql`DELETE FROM productos_lanzamiento WHERE clave = ${clave}`;
    return { ok: true };
  } catch (e) {
    console.error("[quitarLanzamiento] failed:", e);
    return { ok: false, error: "No se pudo quitar la fecha." };
  }
}

/** Saca un producto de los archivados: vuelve a evaluarse con los demás. */
export async function restaurarProducto(clave: string): Promise<Res<object>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  try {
    await sql`DELETE FROM productos_archivados WHERE clave = ${clave}`;
    return { ok: true };
  } catch (e) {
    console.error("[restaurarProducto] failed:", e);
    return { ok: false, error: "No se pudo restaurar." };
  }
}

/** Programa la salida de un producto de "Sacar de carta" (fecha y, si se sabe, con qué se reemplaza). */
export async function programarSalida(input: { nombre: string; fechaSalida: string; reemplazo: string | null }): Promise<Res<object>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const clave = claveByte(input.nombre ?? "");
  if (!clave) return { ok: false, error: "Producto inválido." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.fechaSalida ?? "")) return { ok: false, error: "Elige la fecha de salida." };
  const reemplazo = input.reemplazo?.trim() ? input.reemplazo.trim().slice(0, 120) : null;
  try {
    await sql`
      INSERT INTO decisiones_carta (clave, nombre, tipo, fecha_salida, reemplazo, decidido_por)
      VALUES (${clave}, ${input.nombre.trim()}, 'programar', ${input.fechaSalida}, ${reemplazo}, ${role.quien})
      ON CONFLICT (clave) DO UPDATE SET tipo = 'programar', fecha_salida = EXCLUDED.fecha_salida, reemplazo = EXCLUDED.reemplazo,
        motivo = NULL, hasta = NULL, decidido_por = EXCLUDED.decidido_por, decidido_el = NOW()`;
    return { ok: true };
  } catch (e) {
    console.error("[programarSalida] failed:", e);
    return { ok: false, error: "No se pudo programar la salida." };
  }
}

/** "Lo mantengo": sale de la lista por 3 meses con un motivo. */
export async function mantenerProducto(input: { nombre: string; motivo: string }): Promise<Res<{ hasta: string }>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const clave = claveByte(input.nombre ?? "");
  const motivo = input.motivo?.trim().slice(0, 200);
  if (!clave) return { ok: false, error: "Producto inválido." };
  if (!motivo) return { ok: false, error: "Escribe por qué lo mantienes." };
  try {
    const rows = (await sql`
      INSERT INTO decisiones_carta (clave, nombre, tipo, motivo, hasta, decidido_por)
      VALUES (${clave}, ${input.nombre.trim()}, 'mantener', ${motivo},
              ((NOW() AT TIME ZONE 'America/Lima')::date + INTERVAL '3 months')::date, ${role.quien})
      ON CONFLICT (clave) DO UPDATE SET tipo = 'mantener', motivo = EXCLUDED.motivo, hasta = EXCLUDED.hasta,
        fecha_salida = NULL, reemplazo = NULL, decidido_por = EXCLUDED.decidido_por, decidido_el = NOW()
      RETURNING hasta::text AS hasta
    `) as { hasta: string }[];
    return { ok: true, hasta: rows[0].hasta };
  } catch (e) {
    console.error("[mantenerProducto] failed:", e);
    return { ok: false, error: "No se pudo guardar." };
  }
}

/** Quita una salida programada o un "lo mantengo": el producto vuelve a evaluarse. */
export async function quitarDecision(clave: string): Promise<Res<object>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  try {
    await sql`DELETE FROM decisiones_carta WHERE clave = ${clave}`;
    return { ok: true };
  } catch (e) {
    console.error("[quitarDecision] failed:", e);
    return { ok: false, error: "No se pudo quitar." };
  }
}

/**
 * "Preparar reemplazo": anota desde cuándo está cada producto en la lista
 * (el plazo para decidir son 4 semanas desde ahí) y le pega a cada tarjeta
 * su plazo y el reemplazo anotado. Si un producto sale de la lista, su reloj
 * se reinicia. Sin la tabla (antes de la migración), las tarjetas van sin plazo.
 */
async function seguirPreparar(candidatos: Candidato[], hoy: string): Promise<void> {
  const preparar = candidatos.filter((c) => c.veredicto === "preparar");
  const claves = preparar.map((c) => c.clave);
  try {
    await sql.transaction([
      sql`UPDATE candidatos_seguimiento SET desde = NULL, actualizado_el = NOW()
          WHERE desde IS NOT NULL AND NOT (clave = ANY(${claves}::text[]))`,
      sql`INSERT INTO candidatos_seguimiento (clave, nombre, desde)
          SELECT t.clave, t.nombre, ${hoy}::date FROM unnest(${claves}::text[], ${preparar.map((c) => c.nombre)}::text[]) AS t(clave, nombre)
          ON CONFLICT (clave) DO UPDATE SET desde = COALESCE(candidatos_seguimiento.desde, EXCLUDED.desde), nombre = EXCLUDED.nombre`,
    ]);
    const filas = (await sql`
      SELECT clave, desde::text AS desde, reemplazo FROM candidatos_seguimiento WHERE clave = ANY(${claves}::text[])
    `) as { clave: string; desde: string | null; reemplazo: string | null }[];
    const por = new Map(filas.map((f) => [f.clave, f]));
    for (const c of preparar) {
      const f = por.get(c.clave);
      c.seguimiento = { plazo: f?.desde ? plazoDe(f.desde, hoy) : null, reemplazo: f?.reemplazo ?? null };
    }
  } catch (e) {
    console.error("[seguirPreparar] failed:", e);
  }
}

/** Anota (o borra, con null) con qué se reemplazaría un producto de "Preparar reemplazo". */
export async function anotarReemplazo(nombre: string, reemplazo: string | null): Promise<Res<object>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const clave = claveByte(nombre ?? "");
  if (!clave) return { ok: false, error: "Producto inválido." };
  const texto = reemplazo?.trim() ? reemplazo.trim().slice(0, 120) : null;
  try {
    await sql`
      INSERT INTO candidatos_seguimiento (clave, nombre, reemplazo) VALUES (${clave}, ${nombre.trim()}, ${texto})
      ON CONFLICT (clave) DO UPDATE SET reemplazo = EXCLUDED.reemplazo, actualizado_el = NOW()`;
    return { ok: true };
  } catch (e) {
    console.error("[anotarReemplazo] failed:", e);
    return { ok: false, error: "No se pudo guardar el reemplazo." };
  }
}

/* ─────────── Revisar en una sede: planes de acción y panel del admin ─────────── */

const ACCIONES: AccionPlan[] = ["precio", "vitrina", "ofrecer", "calidad", "otra"];

/**
 * Empieza un plan de acción para un producto en la sede donde anda flojo.
 * Guarda cuánto vendía por día al empezar, para medir en 4 semanas si subió.
 */
export async function crearPlanSede(input: { nombre: string; businessId: number; accion: AccionPlan; detalle: string | null; ventaDiaAntes: number | null }): Promise<Res<object>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  const clave = claveByte(input.nombre ?? "");
  const sede = SEDES.find((x) => x.id === input.businessId && (x.id === 2 || x.id === 3));
  if (!clave || !sede) return { ok: false, error: "Producto o sede inválidos." };
  if (!ACCIONES.includes(input.accion)) return { ok: false, error: "Elige qué se va a hacer." };
  const detalle = input.detalle?.trim() ? input.detalle.trim().slice(0, 200) : null;
  if (input.accion === "otra" && !detalle) return { ok: false, error: "Escribe qué se va a hacer." };
  const antes = typeof input.ventaDiaAntes === "number" && Number.isFinite(input.ventaDiaAntes) ? input.ventaDiaAntes : null;
  try {
    await sql.transaction([
      // Un solo plan activo por producto y sede: el nuevo reemplaza al anterior.
      sql`UPDATE planes_sede SET estado = 'cerrado', cerrado_el = NOW() WHERE clave = ${clave} AND business_id = ${sede.id} AND estado = 'activo'`,
      sql`INSERT INTO planes_sede (clave, nombre, business_id, sede, accion, detalle, venta_dia_antes, creado_por)
          VALUES (${clave}, ${input.nombre.trim()}, ${sede.id}, ${sede.nombre}, ${input.accion}, ${detalle}, ${antes}, ${role.quien})`,
    ]);
    return { ok: true };
  } catch (e) {
    console.error("[crearPlanSede] failed:", e);
    return { ok: false, error: "No se pudo guardar el plan." };
  }
}

/** Cierra un plan (ya se decidió con su resultado): deja de mostrarse. */
export async function cerrarPlanSede(id: number): Promise<Res<object>> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  try {
    await sql`UPDATE planes_sede SET estado = 'cerrado', cerrado_el = NOW() WHERE id = ${id} AND estado = 'activo'`;
    return { ok: true };
  } catch (e) {
    console.error("[cerrarPlanSede] failed:", e);
    return { ok: false, error: "No se pudo cerrar el plan." };
  }
}

export type RevisarEnMiSede = {
  sede: string;
  productos: {
    nombre: string;
    familia: string;
    razon: string;
    mia: ProductoEnSede;
    /** La otra sede, como referencia de lo que el producto puede vender. */
    otra: ProductoEnSede | null;
    conclusion: string | null;
    plan: PlanConResultado | null;
  }[];
  /** Planes activos de la sede cuyo producto ya no está en la lista (mejoró o cambió). */
  planesSinLista: PlanConResultado[];
};

/**
 * Panel del administrador (Fonavi/Centro): los productos que andan flojos en
 * SU sede y bien en la otra, con lo que vende la otra como referencia y el
 * plan de acción que decidió dirección (pedido de Jahnn, 24-sep-2026).
 */
export async function getRevisarEnMiSede(hastaMes: string): Promise<Res<{ data: RevisarEnMiSede | null }>> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  const role = await getSessionRole();
  const bId = await activeBusinessId();
  if (!(role?.kind === "full" || (role?.kind === "admin" && role.sede === bId))) return { ok: false, error: "Sin acceso." };
  const sede = SEDES.find((x) => x.id === bId && (x.id === 2 || x.id === 3));
  if (!sede) return { ok: true, data: null };
  try {
    const { r } = await calcularCandidatos(hastaMes);
    const planes = r.planes.filter((p) => p.businessId === sede.id);
    const productos = r.candidatos
      .filter((c) => c.veredicto === "revisar" && (c.sedeRevisar ?? "").split(" y ").includes(sede.nombre))
      .map((c) => ({
        nombre: c.nombre, familia: c.familia as string, razon: c.razon,
        mia: c.sedes.find((x) => x.businessId === sede.id)!,
        otra: c.sedes.find((x) => x.businessId !== sede.id) ?? null,
        conclusion: c.comparacionSedes?.conclusion ?? null,
        plan: planes.find((p) => p.clave === c.clave) ?? null,
      }))
      .filter((x) => x.mia);
    const enLista = new Set(r.candidatos.filter((c) => c.veredicto === "revisar").map((c) => c.clave));
    return { ok: true, data: { sede: sede.nombre, productos, planesSinLista: planes.filter((p) => !enLista.has(p.clave)) } };
  } catch (e) {
    console.error("[getRevisarEnMiSede] failed:", e);
    return { ok: false, error: "No se pudo armar la lista." };
  }
}

export type CruceAtelier = Cruce & {
  /** Qué días cubre el reporte de productos de cada sede en el mes (null = sin reporte). */
  cobertura: { sedeId: number; sede: string; desde: string | null; hasta: string | null }[];
};

/**
 * Cruce Atelier → cafeterías → mermas del mes (13-nov-2026, lib/productos/cruce-atelier.ts): lo que Atelier vendió a las
 * cafeterías (líneas Y-), lo que Fonavi y Centro vendieron al público y las mermas que registraron. Solo lectura, solo dirección.
 */
export async function getCruceAtelier(month: string): Promise<Res<{ data: CruceAtelier }>> {
  if (!mesValido(month)) return { ok: false, error: "Mes inválido." };
  if (!puedeLeerDireccion(await getSessionRole())) return { ok: false, error: "Solo dirección." };
  try {
    const [y, m] = month.split("-").map(Number);
    const desde = `${month}-01`, hasta = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
    const ventasDe = async (bId: number) => (await sql`
      SELECT product_name_raw AS nombre, SUM(units)::float AS unidades, SUM(revenue)::float AS ingresos,
             MIN(period_start)::text AS desde, MAX(period_end)::text AS hasta
      FROM rotacion_efectiva(${bId}, ${month}) GROUP BY 1
    `) as (LineaVenta & { desde: string; hasta: string })[];
    const [atelier, fonavi, centro, mermas] = await Promise.all([
      ventasDe(ATELIER), ventasDe(2), ventasDe(3),
      sql`SELECT business_id AS "sedeId", producto, SUM(cantidad)::float AS cantidad, MIN(unidad) AS unidad
          FROM merma_items WHERE business_id IN (2, 3) AND date BETWEEN ${desde} AND ${hasta}
          GROUP BY business_id, producto, lower(COALESCE(unidad, ''))` as unknown as Promise<LineaMerma[]>,
    ]);
    const rango = (sedeId: number, sede: string, l: { desde: string; hasta: string }[]) => ({
      sedeId, sede,
      desde: l.length ? l.reduce((a, x) => (x.desde < a ? x.desde : a), l[0].desde) : null,
      hasta: l.length ? l.reduce((a, x) => (x.hasta > a ? x.hasta : a), l[0].hasta) : null,
    });
    return { ok: true, data: { ...cruzar({ atelier, fonavi, centro, mermas }), cobertura: [rango(ATELIER, "Atelier", atelier), rango(2, "Fonavi", fonavi), rango(3, "Centro", centro)] } };
  } catch (e) {
    console.error("[getCruceAtelier] failed:", e);
    return { ok: false, error: "No se pudo armar el cruce de Atelier con las cafeterías." };
  }
}

export type SeriesFinas = {
  /** La venta de cada día por sede (Byte): solo el total, Byte no da ventas por producto y por día. */
  dias: { sedeId: number; fecha: string; total: number }[];
  /** Las semanas que salen de las cargas semanales del reporte de productos (hasta las 8 últimas por sede), por categoría. */
  semanas: SemanaFamilias[];
};

/**
 * Lo fino del comparativo por sede y categoría (14-nov-2026): la venta por día (total de Byte) y por semana (cargas
 * semanales del reporte de productos) de los `meses` que terminan en `hastaMes`. Solo lectura, solo dirección.
 */
export async function getSeriesFinas(hastaMes: string, meses = 12): Promise<Res<{ data: SeriesFinas }>> {
  if (!mesValido(hastaMes)) return { ok: false, error: "Mes inválido." };
  if (!puedeLeerDireccion(await getSessionRole())) return { ok: false, error: "Solo dirección." };
  const lista = mesesAntes(hastaMes, Math.min(12, Math.max(1, meses)));
  const [y, m] = hastaMes.split("-").map(Number);
  const desde = `${lista[0]}-01`, hasta = `${hastaMes}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  try {
    const [dias, cortes] = await Promise.all([
      sql`SELECT business_id AS "sedeId", date::text AS fecha, total::float AS total FROM byte_ventas_efectiva
          WHERE business_id IN (1, 2, 3) AND date BETWEEN ${desde} AND ${hasta} ORDER BY date` as unknown as Promise<SeriesFinas["dias"]>,
      (sql`SELECT business_id AS "sedeId", origen, month, period_start::text AS "periodStart", period_end::text AS "periodEnd", cargado_el::text AS "cargadoEl",
                  product_name_raw AS nombre, units::float AS unidades, revenue::float AS ingresos
           FROM rotacion_cortes WHERE business_id IN (1, 2, 3) AND month = ANY(${lista}::text[])` as unknown as Promise<(Corte & { sedeId: number })[]>).catch(() => []),
    ]);
    const semanas = SEDES.flatMap((s) => semanasDeCortes(cortes.filter((c) => c.sedeId === s.id)).map((w) => semanaPorFamilias(s.id, w)));
    return { ok: true, data: { dias, semanas } };
  } catch (e) {
    console.error("[getSeriesFinas] failed:", e);
    return { ok: false, error: "No se pudo leer la venta por día y por semana." };
  }
}
