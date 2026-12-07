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
import { getBasePalancas } from "./palancas";

const sql = neon(process.env.DATABASE_URL!);
const SEDES = [{ id: 2, nombre: "Fonavi" }, { id: 3, nombre: "Centro" }, { id: 1, nombre: "Atelier" }];
/** El primer mes con Excel de las tres sedes: antes no hay costos ni gastos para un EBITDA. */
const PRIMER_MES_EBITDA = "2026-04";
/** El primer año que se puede elegir. */
const PRIMER_ANIO = 2026;

export type EbitdaMes = {
  /** Meta del mes (%). null = sin meta. */
  meta: number | null;
  /** EBITDA real del mes, si ya cerró (%). */
  real: number | null;
  /** EBITDA real del mismo mes del año anterior (%). */
  anioPasado: number | null;
};

export type ObjetivosAnio = {
  anio: number;
  mesActual: string;
  /** Años que se pueden elegir. */
  anios: number[];
  trimestres: MetasTrimestre[];
  /** «businessId|mes» → EBITDA del mes. */
  ebitda: Record<string, EbitdaMes>;
  /** false = falta la tabla metas_ebitda: se ve pero no se guarda. */
  guardable: boolean;
};

const mesMenosAnio = (mes: string) => `${Number(mes.slice(0, 4)) - 1}${mes.slice(4)}`;

/** EBITDA % real de un mes cerrado (null si no cerró o no hay Excel). */
async function ebitdaReal(id: number, sede: string, mes: string, mesActual: string, hoy: string): Promise<number | null> {
  if (mes >= mesActual || mes < PRIMER_MES_EBITDA) return null;
  const c = await cifrasDeSedeEnMes(sql as never, id, sede, mes, hoy);
  if (!(c.mesCompleto && c.conResultado && (c.ventas ?? 0) > 0)) return null;
  return realDelMes({ ventas: c.ventas ?? 0, costos: c.costos, gastos: c.gastos })?.ebitdaPct ?? null;
}

export async function getObjetivosAnio(anio: number): Promise<{ ok: true; data: ObjetivosAnio } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  const hoy = hoyLima();
  const mesActual = hoy.slice(0, 7);
  const ultimo = Number(mesActual.slice(0, 4)) + 1;
  if (!Number.isInteger(anio) || anio < PRIMER_ANIO || anio > ultimo) return { ok: false, error: "Año inválido." };
  try {
    const meses = mesesDelAnio(anio);
    const [trimestres, metas, reales] = await Promise.all([
      Promise.all([1, 2, 3, 4].map((q) => getMetasTrimestre(`${anio}-${q}`))),
      metasEbitda(SEDES.map((s) => s.id), meses),
      Promise.all(SEDES.flatMap((s) => meses.map(async (mes) => {
        const [real, anioPasado] = await Promise.all([
          ebitdaReal(s.id, s.nombre, mes, mesActual, hoy),
          ebitdaReal(s.id, s.nombre, mesMenosAnio(mes), mesActual, hoy),
        ]);
        return [`${s.id}|${mes}`, { real, anioPasado }] as const;
      }))),
    ]);
    const malo = trimestres.find((t) => !t.ok);
    if (malo && !malo.ok) return { ok: false, error: malo.error };
    const ebitda: Record<string, EbitdaMes> = Object.fromEntries(reales.map(([k, r]) => [k, { meta: metas.metas.get(k) ?? null, ...r }]));
    return {
      ok: true,
      data: {
        anio, mesActual,
        anios: Array.from({ length: ultimo - PRIMER_ANIO + 1 }, (_, i) => PRIMER_ANIO + i),
        trimestres: trimestres.map((t) => (t.ok ? t.data : null)).filter((t): t is MetasTrimestre => t !== null),
        ebitda, guardable: metas.guardable,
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
