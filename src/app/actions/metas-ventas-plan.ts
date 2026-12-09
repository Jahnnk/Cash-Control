"use server";

/**
 * Metas de ventas del bono planificadas por mes (29-nov-2026).
 *
 * Decisión de Jahnn con sus socias: la meta de ventas del bono es dinámica
 * por mes (hay meses altos y meses bajos). Dirección escribe la meta de cada
 * sede y mes en Grupo → Bonos e Incentivos → «Metas de ventas por mes».
 *
 * Regla (la aplica getEntradaCandadoVentas en breakeven.ts):
 *   · mes con meta planificada → manda esa;
 *   · mes sin meta planificada → el promedio automático de siempre
 *     (3 meses cerrados, congelado el primer lunes).
 *
 * Desde el 6-dic-2026 también es la meta de EMPRESA (Jahnn: «la misma»): incluye Atelier, que no
 * tiene bono, y la leen el Dashboard y Sistema de Dirección → Metas (lib/metas-ventas-sql.ts).
 *
 * Ver: dirección completa (incluye finanzas). Escribir: solo dirección total.
 * Los meses ya terminados no se editan (su bono ya se calculó con su meta).
 */

import { neon } from "@neondatabase/serverless";
import { requireFullSession, requireDireccionTotal, getSessionRole } from "@/lib/session-access";
import { todayLima } from "@/lib/money-validation";
import { metaAutomaticaDeVentas } from "./breakeven";

const sql = neon(process.env.DATABASE_URL!);

/** Las sedes con meta de ventas. Atelier no tiene bono: su meta no tiene automática. */
const SEDES_META: { businessId: number; sede: string; bono: boolean }[] = [
  { businessId: 2, sede: "Fonavi", bono: true },
  { businessId: 3, sede: "Centro", bono: true },
  { businessId: 1, sede: "Atelier", bono: false },
];

export type CeldaMetaPlan = {
  /** Meta escrita por dirección. null = sin meta planificada (usa la automática). */
  plan: number | null;
  /** Meta automática congelada ese mes (si ya se congeló). */
  congelada: number | null;
  /** Meta automática de hoy, solo para el mes en curso y el siguiente. */
  automatica: number | null;
};

export type PlanMetasVentas = {
  year: number;
  mesActual: string;
  puedeEditar: boolean;
  sedes: { businessId: number; sede: string; bono: boolean }[];
  /** month (YYYY-MM) → businessId → celda */
  meses: { month: string; celdas: Record<number, CeldaMetaPlan> }[];
};

function siguienteMes(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export async function getPlanMetasVentas(
  year: number,
): Promise<{ ok: true; data: PlanMetasVentas } | { ok: false; error: string }> {
  if (!(await requireFullSession())) return { ok: false, error: "Sin acceso." };
  if (!Number.isInteger(year) || year < 2026 || year > 2100) return { ok: false, error: "Año inválido." };
  try {
    const mesActual = todayLima().slice(0, 7);
    const meses = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
    const ids = SEDES_META.map((s) => s.businessId);
    const idsBono = SEDES_META.filter((s) => s.bono).map((s) => s.businessId);
    const desde = meses[0];
    const hasta = meses[11];

    let planes: { business_id: number; month: string; meta: number }[] = [];
    try {
      planes = (await sql`
        SELECT business_id, month, meta::float AS meta FROM incentive_sales_plan
        WHERE business_id = ANY(${ids}) AND month BETWEEN ${desde} AND ${hasta}
      `) as typeof planes;
    } catch (err) {
      console.error("[getPlanMetasVentas] sin tabla de metas planificadas:", err);
    }
    const congeladas = (await sql`
      SELECT business_id, month, meta::float AS meta FROM incentive_sales_targets
      WHERE business_id = ANY(${ids}) AND month BETWEEN ${desde} AND ${hasta}
    `) as { business_id: number; month: string; meta: number }[];

    // La automática cuesta (lee 6 meses de ventas): solo el mes en curso y el siguiente.
    const conAutomatica = new Set([mesActual, siguienteMes(mesActual)].filter((m) => meses.includes(m)));
    const automaticas = new Map<string, number | null>();
    await Promise.all(
      [...conAutomatica].flatMap((m) =>
        idsBono.map(async (id) => automaticas.set(`${id}|${m}`, await metaAutomaticaDeVentas(id, m))),
      ),
    );

    const data: PlanMetasVentas = {
      year,
      mesActual,
      puedeEditar: await requireDireccionTotal(),
      sedes: SEDES_META,
      meses: meses.map((month) => ({
        month,
        celdas: Object.fromEntries(
          ids.map((id) => [
            id,
            {
              plan: planes.find((p) => p.business_id === id && p.month === month)?.meta ?? null,
              congelada: congeladas.find((c) => c.business_id === id && c.month === month)?.meta ?? null,
              automatica: automaticas.get(`${id}|${month}`) ?? null,
            },
          ]),
        ),
      })),
    };
    return { ok: true, data };
  } catch (err) {
    console.error("[getPlanMetasVentas] failed:", err);
    return { ok: false, error: "No se pudieron leer las metas." };
  }
}

export type CambioMetaPlan = { businessId: number; month: string; meta: number | null };

/**
 * Guarda las metas que cambió dirección. meta null = quitar la meta
 * planificada de ese mes (vuelve a la automática).
 */
export async function guardarMetasVentasPlan(
  cambios: CambioMetaPlan[],
): Promise<{
  ok: true; guardadas: number;
  /** Presupuestos en borrador cuya venta esperada se igualó a la nueva meta. */
  presupuestosSincronizados: number;
  /** «Sede mes» de presupuestos YA APROBADOS que no se tocaron: hay que volver a aprobarlos. */
  presupuestosAprobados: string[];
} | { ok: false; error: string }> {
  if (!(await requireDireccionTotal())) return { ok: false, error: "Solo dirección puede cambiar las metas." };
  if (!Array.isArray(cambios) || cambios.length === 0) return { ok: false, error: "No hay cambios." };
  if (cambios.length > 48) return { ok: false, error: "Demasiados cambios a la vez." };

  const mesActual = todayLima().slice(0, 7);
  const ids = new Set(SEDES_META.map((s) => s.businessId));
  for (const c of cambios) {
    if (!ids.has(c.businessId)) return { ok: false, error: "Sede inválida." };
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c.month)) return { ok: false, error: "Mes inválido." };
    if (c.month < mesActual) return { ok: false, error: "Un mes que ya terminó no se cambia." };
    if (c.meta !== null && (!Number.isFinite(c.meta) || c.meta <= 0 || c.meta >= 10_000_000)) {
      return { ok: false, error: "La meta debe ser un monto mayor a cero." };
    }
  }

  const role = await getSessionRole();
  const quien = role?.kind === "full" ? (role.nombre ?? role.quien) : null;
  try {
    for (const c of cambios) {
      if (c.meta === null) {
        await sql`DELETE FROM incentive_sales_plan WHERE business_id = ${c.businessId} AND month = ${c.month}`;
      } else {
        const meta = Math.round(c.meta * 100) / 100;
        await sql`
          INSERT INTO incentive_sales_plan (business_id, month, meta, actualizado_por, actualizado_el)
          VALUES (${c.businessId}, ${c.month}, ${meta}, ${quien}, now())
          ON CONFLICT (business_id, month)
          DO UPDATE SET meta = EXCLUDED.meta, actualizado_por = EXCLUDED.actualizado_por, actualizado_el = now()
        `;
      }
    }
    // Sincronía con el presupuesto (9-dic-2026, Jahnn: «que se sincronice donde se deba»): la venta esperada
    // de un presupuesto en BORRADOR es la meta. Uno ya aprobado no se toca (sus topes ya fueron a Control de Caja):
    // se avisa para volver a aprobarlo. Quitar la meta no cambia el presupuesto.
    let presupuestosSincronizados = 0;
    const presupuestosAprobados: string[] = [];
    for (const c of cambios) {
      if (c.meta === null) continue;
      const meta = Math.round(c.meta * 100) / 100;
      const filas = (await sql`
        SELECT venta_esperada::float AS venta, aprobado_el IS NOT NULL AS aprobado FROM presupuesto_mes
        WHERE business_id = ${c.businessId} AND mes = ${c.month}
      `) as { venta: number | null; aprobado: boolean }[];
      const f = filas[0];
      if (!f || f.venta === meta) continue;
      if (f.aprobado) {
        presupuestosAprobados.push(`${SEDES_META.find((x) => x.businessId === c.businessId)?.sede ?? c.businessId} ${c.month}`);
        continue;
      }
      await sql`
        UPDATE presupuesto_mes SET venta_esperada = ${meta}, actualizado_por = ${quien}, actualizado_el = now()
        WHERE business_id = ${c.businessId} AND mes = ${c.month} AND aprobado_el IS NULL`;
      presupuestosSincronizados++;
    }
    return { ok: true, guardadas: cambios.length, presupuestosSincronizados, presupuestosAprobados };
  } catch (err) {
    console.error("[guardarMetasVentasPlan] failed:", err);
    return { ok: false, error: "No se pudieron guardar las metas." };
  }
}
