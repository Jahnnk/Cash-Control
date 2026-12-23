"use server";

/**
 * Sistema de Dirección → Objetivos mensuales (antes «Plan del mes», 7-dic-2026). Pedido de Jahnn:
 *   · Elegir el año. Las metas del año por trimestre, mes y sede.
 *   · Cada mes contra el mismo mes del año anterior: venta (meta vs vendido el año pasado, % de aumento)
 *     y EBITDA (meta vs el real del año pasado).
 *   · La escalera del EBITDA: sube mes a mes hasta la meta de diciembre (lib/escalera-ebitda.ts).
 * La venta sale de getMetasTrimestre (sin cálculo nuevo). El EBITDA real = las seis cifras (ventas − costos − gastos),
 * el mismo «plan contra real» del simulador de palancas.
 */

import { neon } from "@neondatabase/serverless";
import { getSessionRole, requireDireccionTotal, requireLectura } from "@/lib/session-access";
import { cifrasDeSedeEnMes, hoyLima } from "@/lib/seis-cifras-sql";
import { realDelMes } from "@/lib/plan-del-mes";
import { simular, GRUPO } from "@/lib/palancas";
import { mesesDelAnio, metaEbitdaValida } from "@/lib/escalera-ebitda";
import { metasEbitda } from "@/lib/metas-ebitda-sql";
import { getMetasTrimestre, type MetasTrimestre } from "./metas-empresa";
import { conciliacionVentas } from "@/lib/ventas-conciliadas-sql";
import { metasDeVentas, claveMeta } from "@/lib/metas-ventas-sql";
import { ventasAnioPasadoManual } from "@/lib/ventas-anio-pasado-sql";
import { getBasePalancas } from "./palancas";

const sql = neon(process.env.DATABASE_URL!);
const SEDES = [{ id: 1, nombre: "Atelier" }, { id: 2, nombre: "Fonavi" }, { id: 3, nombre: "Centro" }];
/** El primer mes con Excel de las tres sedes: antes no hay costos ni gastos para un EBITDA. */
const PRIMER_MES_EBITDA = "2026-04";
/** El primer año que se puede elegir. */
const PRIMER_ANIO = 2026;

export type EbitdaMes = {
  /** Meta del mes (%). null = sin meta. */
  meta: number | null;
  /** EBITDA real del mes, si ya cerró (%). */
  real: number | null;
  /** Meta de margen bruto (%), guardada junto a la de EBITDA. null = sin meta. */
  margenMeta: number | null;
  /** Margen bruto real del mes, si ya cerró (%). */
  margenReal: number | null;
  /** Meta de utilidad neta (%) = meta de EBITDA − impuestos de hoy de la sede. No se guarda: se calcula. */
  utilidadMeta: number | null;
  /** Impuestos de hoy de la sede (% de la venta): utilidadMeta = meta − esto. Editar la utilidad mueve el EBITDA objetivo. */
  impuestosPct: number | null;
  /** Utilidad neta real del mes (= ganancia de las seis cifras), si ya cerró (%). */
  utilidadReal: number | null;
};

/** Venta de referencia de un mes: la real si el mes ya terminó; si no, su meta (marcada). */
export type VentaRef = { monto: number | null; esMeta: boolean; estimado: boolean };

export type ResumenAnio = {
  /** Suma de las metas de venta del año (solo los meses que tienen meta en las tres sedes). */
  ventasMeta: number;
  /** Cuántos meses suman (de 12). */
  mesesConMeta: number;
  /** Lo vendido en esos mismos meses del año anterior. null si falta alguno. */
  ventasAnioPasado: number | null;
  aumentoPct: number | null;
  /** Margen bruto con los costos de hoy (suma de las sedes, últimos meses cerrados). */
  margenBrutoPct: number | null;
  /** Lo que se va en impuestos, en % de la venta (mismos meses): utilidad neta ≈ EBITDA − esto. */
  impuestosPct: number | null;
  /** Los meses cerrados que se usaron. */
  baseMeses: string[];
};

export type ObjetivosAnio = {
  anio: number;
  mesActual: string;
  /** Años que se pueden elegir. */
  anios: number[];
  trimestres: MetasTrimestre[];
  /** «businessId|mes» → EBITDA del mes. */
  ebitda: Record<string, EbitdaMes>;
  /** «businessId|mes» → venta de referencia, desde octubre del año anterior (para «mes anterior» y «último trimestre»). */
  ventasRef: Record<string, VentaRef>;
  resumen: ResumenAnio;
  /** false = falta la tabla metas_ebitda: se ve pero no se guarda. */
  guardable: boolean;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const diasDelMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
const mesMas = (mes: string, n: number) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
};

type RealesMes = { ebitda: number | null; margen: number | null; utilidad: number | null };
const SIN_REAL: RealesMes = { ebitda: null, margen: null, utilidad: null };

/** EBITDA, margen bruto y utilidad neta % reales de un mes cerrado (null si no cerró o no hay Excel). */
async function realesDelMes(id: number, sede: string, mes: string, mesActual: string, hoy: string): Promise<RealesMes> {
  if (mes >= mesActual || mes < PRIMER_MES_EBITDA) return SIN_REAL;
  const c = await cifrasDeSedeEnMes(sql as never, id, sede, mes, hoy);
  const v = c.ventas ?? 0;
  if (!(c.mesCompleto && c.conResultado && v > 0)) return SIN_REAL;
  return {
    ebitda: realDelMes({ ventas: v, costos: c.costos, gastos: c.gastos })?.ebitdaPct ?? null,
    margen: r1(((v - c.costos) / v) * 100),
    utilidad: c.gananciaPct,
  };
}

export async function getObjetivosAnio(anio: number): Promise<{ ok: true; data: ObjetivosAnio } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  const hoy = hoyLima();
  const mesActual = hoy.slice(0, 7);
  const ultimo = Number(mesActual.slice(0, 4)) + 1;
  if (!Number.isInteger(anio) || anio < PRIMER_ANIO || anio > ultimo) return { ok: false, error: "Año inválido." };
  try {
    const meses = mesesDelAnio(anio);
    const ids = SEDES.map((s) => s.id);
    // Desde octubre del año anterior: «mes anterior» de enero y «último trimestre» de enero a marzo.
    const mesesRef = [mesMas(meses[0], -3), mesMas(meses[0], -2), mesMas(meses[0], -1), ...meses];
    // Los últimos meses cerrados: margen bruto e impuestos de hoy.
    const base = [mesMas(mesActual, -3), mesMas(mesActual, -2), mesMas(mesActual, -1)];
    const [trimestres, metas, reales, metasVenta, manuales, cifrasBase] = await Promise.all([
      Promise.all([1, 2, 3, 4].map((q) => getMetasTrimestre(`${anio}-${q}`))),
      metasEbitda(ids, meses),
      Promise.all(SEDES.flatMap((s) => meses.map(async (mes) => [`${s.id}|${mes}`, await realesDelMes(s.id, s.nombre, mes, mesActual, hoy)] as const))),
      metasDeVentas(ids, mesesRef),
      ventasAnioPasadoManual(ids, mesesRef),
      Promise.all(SEDES.flatMap((s) => base.map((mes) => cifrasDeSedeEnMes(sql as never, s.id, s.nombre, mes, hoy)))),
    ]);
    const malo = trimestres.find((t) => !t.ok);
    if (malo && !malo.ok) return { ok: false, error: malo.error };
    const tri = trimestres.map((t) => (t.ok ? t.data : null)).filter((t): t is MetasTrimestre => t !== null);
    // El orden de las sedes en Objetivos: Atelier, Fonavi, Centro (23-dic-2026, pedido de Jahnn).
    const orden = SEDES.map((x) => x.id);
    for (const t of tri) t.sedes.sort((a, b) => orden.indexOf(a.businessId) - orden.indexOf(b.businessId));

    // Venta de referencia: la real si el mes terminó (la escrita a mano manda; si no hay, Byte); si no, la meta.
    const ventasRef: Record<string, VentaRef> = Object.fromEntries(await Promise.all(SEDES.flatMap((s) => mesesRef.map(async (mes) => {
      const k = `${s.id}|${mes}`;
      if (mes < mesActual) {
        const m = manuales.get(k);
        if (m) return [k, { monto: m.monto, esMeta: false, estimado: m.estimado }] as const;
        const c = await conciliacionVentas(s.id, `${mes}-01`, `${mes}-${String(diasDelMes(mes)).padStart(2, "0")}`);
        if (c && c.totalVendido > 0) return [k, { monto: c.totalVendido, esMeta: false, estimado: false }] as const;
      }
      return [k, { monto: metasVenta.get(claveMeta(s.id, mes))?.meta ?? null, esMeta: true, estimado: false }] as const;
    }))));

    // Resumen del año: solo los meses con meta en las tres sedes.
    const celdas = tri.flatMap((t) => t.sedes.flatMap((s) => s.celdas));
    const completos = meses.filter((m) => { const cs = celdas.filter((c) => c.mes === m); return cs.length === SEDES.length && cs.every((c) => c.meta !== null); });
    const delMes = celdas.filter((c) => completos.includes(c.mes));
    const ventasMeta = delMes.reduce((t, c) => t + (c.meta ?? 0), 0);
    const ventasAnioPasado = delMes.every((c) => c.anioPasado.vendido !== null) ? delMes.reduce((t, c) => t + (c.anioPasado.vendido ?? 0), 0) : null;
    const cerrados = cifrasBase.filter((c) => c.mesCompleto && c.conResultado && (c.ventas ?? 0) > 0);
    const vBase = cerrados.reduce((t, c) => t + (c.ventas ?? 0), 0);
    const resumen: ResumenAnio = {
      ventasMeta, mesesConMeta: completos.length, ventasAnioPasado,
      aumentoPct: ventasAnioPasado && ventasAnioPasado > 0 && completos.length > 0 ? Math.round(((ventasMeta - ventasAnioPasado) / ventasAnioPasado) * 10000) / 100 : null,
      margenBrutoPct: vBase > 0 ? r1((cerrados.reduce((t, c) => t + (c.ventas ?? 0) - c.costos, 0) / vBase) * 100) : null,
      impuestosPct: vBase > 0 ? r1((cerrados.reduce((t, c) => t + c.impuestos, 0) / vBase) * 100) : null,
      baseMeses: [...new Set(cerrados.map((c) => c.mes))].sort(),
    };

    // Impuestos de hoy por sede (% de la venta, mismos meses cerrados): utilidad neta objetivo = EBITDA objetivo − esto.
    const impuestosSede = new Map(SEDES.map((s) => {
      const cs = cerrados.filter((c) => c.businessId === s.id);
      const v = cs.reduce((t, c) => t + (c.ventas ?? 0), 0);
      return [s.id, v > 0 ? (cs.reduce((t, c) => t + c.impuestos, 0) / v) * 100 : null] as const;
    }));
    const ebitda: Record<string, EbitdaMes> = Object.fromEntries(reales.map(([k, real]) => {
      const meta = metas.metas.get(k) ?? null;
      const imp = impuestosSede.get(Number(k.split("|")[0])) ?? null;
      return [k, {
        meta, real: real.ebitda,
        margenMeta: metas.margenes.get(k) ?? null, margenReal: real.margen,
        utilidadMeta: meta !== null && imp !== null ? r1(meta - imp) : null, utilidadReal: real.utilidad,
        impuestosPct: imp !== null ? Math.round(imp * 100) / 100 : null,
      }];
    }));
    return {
      ok: true,
      data: {
        anio, mesActual,
        anios: Array.from({ length: ultimo - PRIMER_ANIO + 1 }, (_, i) => PRIMER_ANIO + i),
        trimestres: tri, ebitda, ventasRef, resumen, guardable: metas.guardable,
      },
    };
  } catch (e) {
    console.error("[getObjetivosAnio] failed:", e);
    return { ok: false, error: "No se pudieron leer los objetivos del año." };
  }
}

export type PartidaEscalera = { businessId: number; sede: string; hoyPct: number | null; meses: string[] };

/** El EBITDA de hoy de cada sede (promedio de los últimos meses cerrados): el mismo «hoy» del simulador. */
export async function getPartidasEscalera(): Promise<{ ok: true; data: PartidaEscalera[] } | { ok: false; error: string }> {
  const base = await getBasePalancas();
  if (!base.ok) return { ok: false, error: base.error };
  return {
    ok: true,
    data: base.data.sedes.filter((s) => s.businessId !== GRUPO).map((s) => ({
      businessId: s.businessId, sede: s.sede,
      hoyPct: s.base ? simular(s.base.palancas).ebitdaPct : null,
      meses: s.base?.meses ?? [],
    })),
  };
}

export type FilaMetaEbitda = { businessId: number; mes: string; pct: number };

/** Guarda metas de EBITDA. Solo dirección total; solo el mes en curso o los siguientes. */
export async function guardarMetasEbitda(filas: FilaMetaEbitda[]): Promise<{ ok: true; data: { guardadas: number } } | { ok: false; error: string }> {
  if (!(await requireDireccionTotal())) return { ok: false, error: "Solo dirección puede cambiar las metas." };
  if (!Array.isArray(filas) || filas.length === 0 || filas.length > 120) return { ok: false, error: "No hay metas para guardar." };
  const mesActual = hoyLima().slice(0, 7);
  const limpias: FilaMetaEbitda[] = [];
  for (const f of filas) {
    if (!SEDES.some((s) => s.id === f?.businessId)) return { ok: false, error: "Sede inválida." };
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(f?.mes ?? "")) return { ok: false, error: "Mes inválido." };
    if (f.mes < mesActual) return { ok: false, error: "Un mes que ya terminó no se cambia." };
    const pct = metaEbitdaValida(f.pct);
    if (pct === null) return { ok: false, error: "La meta de EBITDA debe estar entre −50% y 80%." };
    limpias.push({ businessId: f.businessId, mes: f.mes, pct });
  }
  const role = await getSessionRole();
  const quien = role?.kind === "full" ? (role.nombre ?? role.quien) : null;
  try {
    for (const f of limpias) {
      await sql`
        INSERT INTO metas_ebitda (business_id, month, ebitda_pct, actualizado_por) VALUES (${f.businessId}, ${f.mes}, ${f.pct}, ${quien})
        ON CONFLICT (business_id, month) DO UPDATE SET ebitda_pct = EXCLUDED.ebitda_pct, actualizado_por = EXCLUDED.actualizado_por, actualizado_el = now()`;
    }
    return { ok: true, data: { guardadas: limpias.length } };
  } catch (e) {
    console.error("[guardarMetasEbitda] failed:", e);
    return { ok: false, error: "No se pudieron guardar las metas de EBITDA." };
  }
}

/**
 * Corrige a mano la venta de un mes que ya terminó (9-dic-2026, pedido de Jahnn: la casilla
 * «Ventas 2026» de Objetivos se edita con su Excel). La cifra a mano manda sobre Byte.
 * monto = null → borra la cifra a mano y vuelve a Byte.
 * No cambia ninguna meta: solo la venta con la que se compara.
 */
export async function guardarVentaAnioPasado(businessId: number, mes: string, monto: number | null): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireDireccionTotal())) return { ok: false, error: "Solo dirección puede corregir la venta." };
  if (!SEDES.some((s) => s.id === businessId)) return { ok: false, error: "Sede inválida." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes ?? "")) return { ok: false, error: "Mes inválido." };
  if (mes >= hoyLima().slice(0, 7)) return { ok: false, error: "Solo se corrige la venta de un mes que ya terminó." };
  if (monto !== null && (!Number.isFinite(monto) || monto <= 0 || monto >= 10_000_000)) return { ok: false, error: "Escribe una venta mayor a cero." };
  const role = await getSessionRole();
  const quien = role?.kind === "full" ? (role.nombre ?? role.quien) : null;
  try {
    if (monto === null) {
      await sql`DELETE FROM ventas_anio_pasado_manual WHERE business_id = ${businessId} AND month = ${mes}`;
    } else {
      const m = Math.round(monto * 100) / 100;
      await sql`
        INSERT INTO ventas_anio_pasado_manual (business_id, month, monto, estimado, nota, actualizado_por)
        VALUES (${businessId}, ${mes}, ${m}, false, 'Corregida a mano en Objetivos mensuales.', ${quien})
        ON CONFLICT (business_id, month) DO UPDATE SET monto = EXCLUDED.monto, estimado = false, nota = EXCLUDED.nota,
          actualizado_por = EXCLUDED.actualizado_por, actualizado_el = now()`;
    }
    return { ok: true };
  } catch (e) {
    console.error("[guardarVentaAnioPasado] failed:", e);
    return { ok: false, error: "No se pudo guardar la venta." };
  }
}

/**
 * Cambia la meta de margen bruto (%) de un mes, con un clic desde Objetivos (9-dic-2026). Vive en la misma fila
 * que la meta de EBITDA (metas_ebitda.margen_bruto_pct): si el mes no tiene EBITDA objetivo, primero va ese.
 * Solo dirección total; solo el mes en curso o los siguientes. No toca el presupuesto.
 */
export async function guardarMetaMargenBruto(businessId: number, mes: string, pct: number): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireDireccionTotal())) return { ok: false, error: "Solo dirección puede cambiar las metas." };
  if (!SEDES.some((s) => s.id === businessId)) return { ok: false, error: "Sede inválida." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes ?? "")) return { ok: false, error: "Mes inválido." };
  if (mes < hoyLima().slice(0, 7)) return { ok: false, error: "Un mes que ya terminó no se cambia." };
  if (typeof pct !== "number" || !Number.isFinite(pct) || pct < -50 || pct > 95) return { ok: false, error: "El margen bruto debe estar entre −50% y 95%." };
  const role = await getSessionRole();
  const quien = role?.kind === "full" ? (role.nombre ?? role.quien) : null;
  try {
    const filas = await sql`
      UPDATE metas_ebitda SET margen_bruto_pct = ${r1(pct)}, actualizado_por = ${quien}, actualizado_el = now()
      WHERE business_id = ${businessId} AND month = ${mes} RETURNING month`;
    if (filas.length === 0) return { ok: false, error: "Ese mes todavía no tiene EBITDA objetivo: ponlo primero." };
    return { ok: true };
  } catch (e) {
    console.error("[guardarMetaMargenBruto] failed:", e);
    return { ok: false, error: "No se pudo guardar el margen bruto." };
  }
}
