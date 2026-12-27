"use server";

/**
 * Objetivos mensuales · el presupuesto de cada celda (pedido de Jahnn, 9-dic-2026).
 * Lee y guarda el MISMO presupuesto de «Gastos del mes» (presupuesto_mes + presupuesto_linea): no hay tabla nueva.
 *   · Resumen por celda: gastos fijos, variables y pagos de préstamos — presupuesto, gastado, saldo y alerta.
 *   · Detalle: cada categoría con su presupuesto, lo gastado y la sugerencia (solo con datos confiables).
 *   · Guardar: cambia solo las categorías editadas; no toca un presupuesto aprobado ni meses pasados.
 * El cálculo vive en lib/objetivos-presupuesto.ts.
 */

import { neon } from "@neondatabase/serverless";
import { getSessionRole, requireDireccionTotal, requireLectura } from "@/lib/session-access";
import { gastoPorCategoria, planDe, ventasPorMes } from "@/lib/presupuesto-datos";
import { modoPorDefecto, montoDe, type Linea, type Modo } from "@/lib/presupuesto";
import { cifrasDeSedeEnMes, hoyLima } from "@/lib/seis-cifras-sql";
import {
  CATEGORIAS_DE_GRUPO, GRUPOS, grupoDe, mezclarLineas, resumenCelda, sugerenciaConfiable, ventaBaseDe,
  type Grupo, type MesBase, type ResumenCelda, type Sugerencia,
} from "@/lib/objetivos-presupuesto";
import { lineasDelEbitda } from "@/lib/objetivos-tarjeta";
import { guardarPresupuesto } from "./presupuesto";

const sql = neon(process.env.DATABASE_URL!);
const SEDES = [{ id: 3, nombre: "Centro" }, { id: 2, nombre: "Fonavi" }, { id: 1, nombre: "Atelier" }];
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const finDeMes = (mes: string) => {
  const [y, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const mesMas = (mes: string, n: number) => {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

async function metaDeVentas(bId: number, mes: string): Promise<number | null> {
  const r = (await sql`SELECT meta::float AS meta FROM incentive_sales_plan WHERE business_id = ${bId} AND month = ${mes}`) as { meta: number | null }[];
  return r[0]?.meta ?? null;
}

export type CeldaPresupuesto = {
  /** ¿Hay alguna línea de presupuesto? */
  tienePlan: boolean;
  aprobado: boolean;
  /** La venta con la que los % pasan a soles (la real si el mes cerró). */
  ventaBase: number | null;
  resumen: ResumenCelda;
  /** Las líneas que entran en el EBITDA (costos y gastos): la tarjeta las calcula con la meta que se ve. */
  lineasEbitda: Linea[];
};

/** El resumen de presupuesto de las tres sedes para los meses dados (un trimestre). Clave `${businessId}|${mes}`. */
export async function getPresupuestoCeldas(meses: string[]): Promise<{ ok: true; data: Record<string, CeldaPresupuesto> } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  if (!Array.isArray(meses) || !meses.length || meses.length > 12 || !meses.every((m) => MES_RE.test(m))) return { ok: false, error: "Meses inválidos." };
  try {
    const hoy = hoyLima();
    const mesActual = hoy.slice(0, 7);
    const ordenados = [...meses].sort();
    const conReal = ordenados.filter((m) => m <= mesActual);
    const desde = `${ordenados[0]}-01`;
    const hasta = conReal.length ? (finDeMes(conReal[conReal.length - 1]) < hoy ? finDeMes(conReal[conReal.length - 1]) : hoy) : null;
    const porSede = await Promise.all(SEDES.map(async (s) => {
      const [planes, gastos, ventas] = await Promise.all([
        Promise.all(ordenados.map((m) => planDe(s.id, m))),
        hasta ? gastoPorCategoria(s.id, desde, hasta) : Promise.resolve([]),
        hasta ? ventasPorMes(s.id, desde, hasta) : Promise.resolve(new Map<string, number>()),
      ]);
      return ordenados.map((mes, i) => {
        const plan = planes[i];
        const real: Record<string, number> = {};
        for (const g of gastos.filter((x) => x.mes === mes)) real[g.categoria] = (real[g.categoria] ?? 0) + g.monto;
        const ventaBase = ventaBaseDe(plan.cab?.ventaEsperada ?? null, ventas.get(mes) ?? null, mes < mesActual);
        const celda: CeldaPresupuesto = {
          tienePlan: plan.lineas.some((l) => grupoDe(l.categoria) !== null),
          aprobado: !!plan.cab?.aprobadoEl,
          ventaBase,
          resumen: resumenCelda(plan.lineas, real, ventaBase),
          lineasEbitda: lineasDelEbitda(plan.lineas),
        };
        return [`${s.id}|${mes}`, celda] as const;
      });
    }));
    return { ok: true, data: Object.fromEntries(porSede.flat()) };
  } catch (e) {
    console.error("[getPresupuestoCeldas] failed:", e);
    return { ok: false, error: "No se pudo cargar el presupuesto." };
  }
}

export type CategoriaDetalle = {
  categoria: string;
  modo: Modo;
  /** Lo guardado en el presupuesto (S/ o %). null = sin línea. */
  valor: number | null;
  /** El presupuesto en soles (null si no hay línea o falta la venta para un %). */
  presupuesto: number | null;
  real: number;
  /** Lo sugerido (S/ o %, en el mismo modo). null = sin sugerencia. */
  sugerido: number | null;
};

export type DetalleCelda = {
  businessId: number;
  sede: string;
  mes: string;
  aprobado: boolean;
  /** Se puede editar: mes en curso o futuro, presupuesto sin aprobar y dirección total. */
  editable: boolean;
  /** Por qué no se puede editar (null si se puede). */
  bloqueo: string | null;
  meta: number | null;
  ventaEsperada: number | null;
  ventaReal: number | null;
  ventaBase: number | null;
  grupos: Record<Grupo, CategoriaDetalle[]>;
  resumen: ResumenCelda;
  sugerencia: Sugerencia;
};

/** El detalle de una celda: cada categoría de los tres grupos, lo gastado y la sugerencia confiable. */
export async function getDetallePresupuestoCelda(businessId: number, mes: string): Promise<{ ok: true; data: DetalleCelda } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  const sede = SEDES.find((s) => s.id === businessId);
  if (!sede) return { ok: false, error: "Sede inválida." };
  if (!MES_RE.test(mes ?? "")) return { ok: false, error: "Mes inválido." };
  try {
    const hoy = hoyLima();
    const mesActual = hoy.slice(0, 7);
    const hasta = finDeMes(mes) < hoy ? finDeMes(mes) : hoy;
    // Los 3 últimos meses cerrados antes del mes (o antes de hoy, si el mes es futuro).
    const ultimoCerrado = mes <= mesActual ? mesMas(mes, -1) : mesMas(mesActual, -1);
    const base = [mesMas(ultimoCerrado, -2), mesMas(ultimoCerrado, -1), ultimoCerrado];
    const [plan, meta, gastoMes, ventasMes, gastoBase, ventasBase, cifrasBase, role] = await Promise.all([
      planDe(businessId, mes),
      metaDeVentas(businessId, mes),
      mes <= mesActual ? gastoPorCategoria(businessId, `${mes}-01`, hasta) : Promise.resolve([]),
      mes <= mesActual ? ventasPorMes(businessId, `${mes}-01`, hasta) : Promise.resolve(new Map<string, number>()),
      gastoPorCategoria(businessId, `${base[0]}-01`, finDeMes(base[2])),
      ventasPorMes(businessId, `${base[0]}-01`, finDeMes(base[2])),
      Promise.all(base.map((m) => cifrasDeSedeEnMes(sql as never, businessId, sede.nombre, m, hoy))),
      getSessionRole(),
    ]);

    const real: Record<string, number> = {};
    for (const g of gastoMes) real[g.categoria] = (real[g.categoria] ?? 0) + g.monto;
    const ventaReal = ventasMes.get(mes) ?? null;
    const ventaEsperada = plan.cab?.ventaEsperada ?? meta;
    const ventaBase = ventaBaseDe(ventaEsperada, ventaReal, mes < mesActual);

    const mesesBase: MesBase[] = base.map((m, i) => {
      const r: Record<string, number> = {};
      for (const g of gastoBase.filter((x) => x.mes === m)) r[g.categoria] = g.monto;
      return { businessId, mes: m, ventas: ventasBase.get(m) ?? null, real: r, mesCompleto: cifrasBase[i].mesCompleto, conResultado: cifrasBase[i].conResultado };
    });
    const sugerencia = sugerenciaConfiable(mesesBase);
    const sugeridoDe = new Map(sugerencia.confiable ? sugerencia.lineas.map((l) => [l.categoria, l]) : []);

    const lineaDe = new Map(plan.lineas.map((l) => [l.categoria, l]));
    const grupos = Object.fromEntries(GRUPOS.map((g) => [g, CATEGORIAS_DE_GRUPO[g].map((categoria): CategoriaDetalle => {
      const l = lineaDe.get(categoria);
      const modo = l?.modo ?? modoPorDefecto(categoria);
      const s = sugeridoDe.get(categoria);
      return {
        categoria, modo, valor: l?.valor ?? null,
        presupuesto: l ? montoDe(l, ventaBase) : null,
        real: Math.round((real[categoria] ?? 0) * 100) / 100,
        // La sugerencia solo si está en el mismo modo que la línea (si no, no se compara).
        sugerido: s && s.modo === modo ? s.valor : null,
      };
    })])) as Record<Grupo, CategoriaDetalle[]>;

    const aprobado = !!plan.cab?.aprobadoEl;
    const direccion = role?.kind === "full" && !role.finanzas;
    const bloqueo = !direccion ? "Solo la dirección cambia el presupuesto."
      : mes < mesActual ? "Mes cerrado: el presupuesto ya no se cambia."
      : aprobado ? "Presupuesto aprobado: para cambiarlo, reábrelo en «Gastos del mes»."
      : null;
    return {
      ok: true,
      data: {
        businessId, sede: sede.nombre, mes, aprobado, editable: bloqueo === null, bloqueo, meta,
        ventaEsperada, ventaReal, ventaBase, grupos, resumen: resumenCelda(plan.lineas, real, ventaBase), sugerencia,
      },
    };
  } catch (e) {
    console.error("[getDetallePresupuestoCelda] failed:", e);
    return { ok: false, error: "No se pudo cargar el presupuesto." };
  }
}

/**
 * Guarda lo editado en la celda dentro del presupuesto de «Gastos del mes». Cambia solo las categorías de los
 * tres grupos que vienen en `cambios` (valor null o 0 = quitar). La venta esperada: la del presupuesto o, si
 * todavía no hay presupuesto, la meta de ventas del mes. Solo dirección total, mes en curso o futuro, sin aprobar.
 */
export async function guardarPresupuestoCelda(input: {
  businessId: number; mes: string; cambios: { categoria: string; valor: number | null }[];
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireDireccionTotal())) return { ok: false, error: "Solo la dirección cambia el presupuesto." };
  if (!SEDES.some((s) => s.id === input?.businessId)) return { ok: false, error: "Sede inválida." };
  if (!MES_RE.test(input?.mes ?? "")) return { ok: false, error: "Mes inválido." };
  if (input.mes < hoyLima().slice(0, 7)) return { ok: false, error: "Mes cerrado: el presupuesto ya no se cambia." };
  const cambios = Array.isArray(input.cambios) ? input.cambios : [];
  if (!cambios.length) return { ok: false, error: "No hay cambios." };
  for (const c of cambios) {
    if (grupoDe(c?.categoria) === null) return { ok: false, error: `«${c?.categoria}» no se edita aquí.` };
    if (c.valor !== null && (!Number.isFinite(Number(c.valor)) || Number(c.valor) < 0)) return { ok: false, error: `${c.categoria}: escribe un monto de cero o más.` };
  }
  try {
    const [plan, meta] = await Promise.all([planDe(input.businessId, input.mes), metaDeVentas(input.businessId, input.mes)]);
    if (plan.cab?.aprobadoEl) return { ok: false, error: "Presupuesto aprobado: para cambiarlo, reábrelo en «Gastos del mes»." };
    const modoDe = new Map(plan.lineas.map((l) => [l.categoria, l.modo]));
    const lineas: Linea[] = mezclarLineas(plan.lineas, cambios.map((c) => ({
      categoria: c.categoria, valor: c.valor === null ? null : Number(c.valor), modo: modoDe.get(c.categoria) ?? modoPorDefecto(c.categoria),
    })));
    return await guardarPresupuesto({ businessId: input.businessId, mes: input.mes, ventaEsperada: plan.cab?.ventaEsperada ?? meta, lineas });
  } catch (e) {
    console.error("[guardarPresupuestoCelda] failed:", e);
    return { ok: false, error: "No se pudo guardar el presupuesto." };
  }
}
