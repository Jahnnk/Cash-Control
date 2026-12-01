"use server";

/**
 * EIRS · CAPA 1 — Recolector de HECHOS (solo lectura, genérico por unidad).
 *
 * Reúne el mes del reporte + 3 meses históricos para cualquier unidad de
 * negocio (o el grupo completo), reutilizando las definiciones canónicas:
 * ventas (salesInRange) y gasto operativo (opExpensesInRange) del Centro
 * de Comando — el reporte y el dashboard nunca discrepan en definición.
 *
 * Capacidades DETECTADAS por datos (no por IDs): una unidad "tiene CxC" si
 * existen filas suyas, "tiene presupuesto" si hay semáforos configurados, etc.
 * Única atadura del modelo de datos actual: las CxC (fonavi_receivables)
 * pertenecen a la unidad productora (ver RECEIVABLES_OWNER_UNIT).
 */

import { db } from "@/db";
import { neon } from "@neondatabase/serverless";
import { recuperosDelPeriodo, recuperosOperativosPorCategoria, totalRecuperos } from "@/lib/recuperos-sql";
import { CATEGORIAS_FUERA_DE_OPERACION } from "@/lib/reglas-gasto";
import { sql } from "drizzle-orm";
import { activeBusinessId } from "@/lib/active-business";
import { requireFullSession } from "@/lib/session-access";
import { salesInRange, opExpensesInRange } from "./command-center";
import { evaluarCobertura } from "@/lib/report/cobertura";
import { categoriasPresupuestadas, colorDe, NOMBRE_SEDE, presupuestoDeSede } from "@/lib/presupuesto-datos";
import { TOLERANCIA_PCT } from "@/lib/presupuesto";
import { etiquetaPeriodo, mesesDelRango, rotuloCorto, sumarMeses, MAX_MESES_PERIODO, type Periodo } from "@/lib/report/periodo";
import { combinarCobertura } from "@/lib/report/cobertura";
import type {
  ReportFacts,
  ReportScope,
  BusinessUnitRef,
  UnitFacts,
  MonthlyBasics,
  CategoryMonth,
  BudgetFact,
} from "@/lib/report/types";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Restricción del modelo de datos actual: fonavi_receivables no tiene
 *  columna de unidad acreedora — pertenecen a la unidad productora (id 1).
 *  Si el modelo algún día la agrega, solo cambia esta constante. */
const RECEIVABLES_OWNER_UNIT = 1;

function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  return { start: `${month}-01`, end: `${month}-${String(daysInMonth).padStart(2, "0")}`, daysInMonth };
}

function monthLabelOf(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString("es-PE", { month: "long", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Liquidez (banco + caja) al cierre de una fecha. null si nunca hubo banco registrado. */
async function liquidityAt(bId: number, date: string): Promise<{ bank: number; cash: number } | null> {
  const bank = (await db.execute(sql`
    SELECT bank_balance_real::float AS b FROM daily_records
    WHERE business_id = ${bId} AND bank_balance_real IS NOT NULL AND archived = false AND date <= ${date}
    ORDER BY date DESC LIMIT 1
  `)).rows[0] as { b: number } | undefined;
  if (!bank) return null;
  const cash = (await db.execute(sql`
    SELECT (
      COALESCE((SELECT initial_cash_balance FROM businesses WHERE id = ${bId}), 0)
      + COALESCE((SELECT SUM(amount) FROM bank_income_items WHERE business_id = ${bId} AND payment_method = 'efectivo' AND archived = false AND date <= ${date}), 0)
      - COALESCE((SELECT SUM(amount) FROM expenses WHERE business_id = ${bId} AND payment_method = 'efectivo' AND archived = false AND date <= ${date}), 0)
    )::float AS c
  `)).rows[0] as { c: number };
  return { bank: r2(Number(bank.b)), cash: r2(Number(cash.c)) };
}

const sqlNeon = neon(process.env.DATABASE_URL!);

/** Gasto bruto del rango (porción unidad; sin excluir categorías del EBITDA), menos lo que otras sedes o personas devolvieron. */
async function grossExpensesInRange(bId: number, start: string, end: string): Promise<number> {
  const recup = recuperosDelPeriodo(sqlNeon as never, bId, start, end);
  const r = (await db.execute(sql`
    SELECT COALESCE(SUM(CASE WHEN is_shared THEN COALESCE(atelier_amount, amount) ELSE amount END), 0)::float AS t
    FROM expenses
    WHERE business_id = ${bId} AND date >= ${start} AND date <= ${end}
      AND is_special_loan = false AND is_internal_transfer = false AND archived = false
      AND payment_method <> 'pendiente_atelier'
  `)).rows[0] as { t: number };
  return r2(Number(r.t) - totalRecuperos((await recup).recuperos));
}

/** Rango de fechas de un periodo de meses enteros (desde el 1 del primero al último día del último). */
function periodBounds(desde: string, hasta: string) {
  const start = monthBounds(desde).start;
  const end = monthBounds(hasta).end;
  const days = mesesDelRango(desde, hasta).reduce((s, m) => s + monthBounds(m).daysInMonth, 0);
  return { start, end, days };
}

/** Cifras base de un periodo (un mes o varios). `month` es su rótulo: «2026-09» o «jun–ago 26». */
async function monthlyBasics(bId: number, desde: string, hasta: string = desde): Promise<MonthlyBasics> {
  const { start, end } = periodBounds(desde, hasta);
  const month = rotuloCorto(desde, hasta);
  const [sales, opExpenses, grossExpenses, liq] = await Promise.all([
    salesInRange(bId, start, end),
    opExpensesInRange(bId, start, end),
    grossExpensesInRange(bId, start, end),
    liquidityAt(bId, end),
  ]);
  return {
    month,
    sales: r2(sales),
    opExpenses: r2(opExpenses),
    grossExpenses,
    ebitda: r2(sales - opExpenses),
    liquidityEnd: liq ? r2(liq.bank + liq.cash) : null,
  };
}

/**
 * Días de venta cargados, cuáles faltan, y hasta cuándo llegan los
 * gastos, de UNA unidad.
 *
 * ─── La unión, no el máximo ───
 *
 * La primera versión tomaba el MÁXIMO de las tres fuentes. Jahnn
 * (9-sep-2026): "los primeros días de agosto yo estaba llenando estos
 * datos directamente en el sistema, entonces quisiera que concilies lo
 * del excel + lo que yo llené".
 *
 * Tenía razón: si él cubrió del 1 al 5 en el cierre diario y el
 * administrador del 6 en adelante en su registro, el máximo se queda con
 * una de las dos rachas y descarta la otra. Ahora se pregunta día por
 * día si EXISTE el dato en cualquiera de las tres, que es la pregunta
 * real: un día está cubierto si alguien lo registró, no importa quién.
 *
 * ─── Y se devuelve QUÉ días faltan ───
 *
 * "Faltan 6 días" no le sirve a nadie. "sáb 1, dom 2, dom 9, dom 16,
 * dom 23, dom 30" se lee de un vistazo: cinco domingos seguidos son una
 * sede que no abrió, no un problema de carga. El dato tiene que dejar
 * ver el patrón.
 */
async function coberturaDeUnidad(unit: BusinessUnitRef, month: string): Promise<{
  unitId: number; unitName: string; diasConVenta: number;
  diasFaltantes: string[]; ultimoGasto: string | null;
}> {
  const { start, end } = monthBounds(month);
  const dias = (await db.execute(sql`
    SELECT gs::date::text AS dia,
           (EXISTS (SELECT 1 FROM upselling_daily u
                     WHERE u.business_id = ${unit.id} AND u.date = gs::date AND u.revenue > 0)
         OR EXISTS (SELECT 1 FROM daily_records dr
                     WHERE dr.business_id = ${unit.id} AND dr.date = gs::date
                       AND dr.archived = false AND dr.byte_total > 0)
         OR EXISTS (SELECT 1 FROM byte_sales_daily b
                     WHERE b.business_id = ${unit.id} AND b.date = gs::date
                       AND (b.efectivo + b.yape_plin + b.pos) > 0)) AS cubierto
    FROM generate_series(${start}::date, ${end}::date, '1 day') gs
    ORDER BY gs
  `)).rows as { dia: string; cubierto: boolean }[];

  const ultimoGasto = ((await db.execute(sql`
    SELECT MAX(date)::text AS d FROM expenses
    WHERE business_id = ${unit.id} AND date >= ${start} AND date <= ${end} AND archived = false
  `)).rows[0] as { d: string | null }).d;

  // Un día futuro no "falta": todavía no ocurrió.
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const pasados = dias.filter((d) => d.dia <= hoy);

  return {
    unitId: unit.id,
    unitName: unit.name,
    diasConVenta: pasados.filter((d) => d.cubierto).length,
    diasFaltantes: pasados.filter((d) => !d.cubierto).map((d) => d.dia),
    ultimoGasto,
  };
}

/** Exportada también para el smoke-test de datos reales (scripts/). */
export async function collectUnitFacts(unit: BusinessUnitRef, month: string, hasta: string = month): Promise<UnitFacts> {
  const bId = unit.id;
  // Periodo del reporte: un mes (como siempre) o varios meses enteros. La historia son los 3 periodos
  // anteriores del MISMO largo (sep–nov se compara con jun–ago, mar–may y dic–feb).
  const n = mesesDelRango(month, hasta).length;
  const { start, end, days: daysInMonth } = periodBounds(month, hasta);
  const p1 = { desde: sumarMeses(month, -n), hasta: sumarMeses(month, -1) };
  const p2 = { desde: sumarMeses(month, -2 * n), hasta: sumarMeses(month, -n - 1) };
  const p3 = { desde: sumarMeses(month, -3 * n), hasta: sumarMeses(month, -2 * n - 1) };
  const window3 = monthBounds(p3.desde).start; // inicio de la ventana de 3 periodos previos
  const window3End = monthBounds(p1.hasta).end;

  const [current, h3, h2, h1] = await Promise.all([
    monthlyBasics(bId, month, hasta),
    monthlyBasics(bId, p3.desde, p3.hasta),
    monthlyBasics(bId, p2.desde, p2.hasta),
    monthlyBasics(bId, p1.desde, p1.hasta),
  ]);

  // ── Categorías: mes + promedio de 3 meses previos + cost_group + top movs ──
  const catFilter = sql`
    e.business_id = ${bId} AND e.is_special_loan = false AND e.is_internal_transfer = false
    AND e.archived = false AND e.payment_method <> 'pendiente_atelier'
    AND e.category NOT IN (${sql.join(CATEGORIAS_FUERA_DE_OPERACION.map((c) => sql`${c}`), sql`, `)})
  `;
  const catMonth = (await db.execute(sql`
    SELECT e.category, COALESCE(SUM(CASE WHEN e.is_shared THEN COALESCE(e.atelier_amount, e.amount) ELSE e.amount END), 0)::float AS t
    FROM expenses e WHERE ${catFilter} AND e.date >= ${start} AND e.date <= ${end}
    GROUP BY e.category
  `)).rows as { category: string; t: number }[];
  const catWindow = (await db.execute(sql`
    SELECT e.category, COALESCE(SUM(CASE WHEN e.is_shared THEN COALESCE(e.atelier_amount, e.amount) ELSE e.amount END), 0)::float AS t
    FROM expenses e WHERE ${catFilter} AND e.date >= ${window3} AND e.date <= ${window3End}
    GROUP BY e.category
  `)).rows as { category: string; t: number }[];
  // Lo que otras sedes o personas devolvieron resta de su categoría (una sola fuente, lib/recuperos-sql.ts).
  const [recMes, recVentana] = await Promise.all([
    recuperosOperativosPorCategoria(sqlNeon as never, bId, start, end),
    recuperosOperativosPorCategoria(sqlNeon as never, bId, window3, window3End),
  ]);
  const restar = (lista: { category: string; t: number }[], rec: Map<string, number>) => {
    for (const [category, x] of rec) {
      const f = lista.find((c) => c.category === category);
      if (f) f.t = Number(f.t) - x; else lista.push({ category, t: -x });
    }
  };
  restar(catMonth, recMes);
  restar(catWindow, recVentana);
  const costGroups = (await db.execute(sql`
    SELECT name, cost_group FROM expense_categories WHERE business_id = ${bId}
  `)).rows as { name: string; cost_group: string | null }[];
  const topMoves = (await db.execute(sql`
    SELECT category, concept, date::text AS date,
           (CASE WHEN is_shared THEN COALESCE(atelier_amount, amount) ELSE amount END)::float AS amount,
           ROW_NUMBER() OVER (PARTITION BY category ORDER BY (CASE WHEN is_shared THEN COALESCE(atelier_amount, amount) ELSE amount END) DESC) AS rn
    FROM expenses e WHERE ${catFilter} AND e.date >= ${start} AND e.date <= ${end}
  `)).rows as { category: string; concept: string; date: string; amount: number; rn: string | number }[];

  const windowMap = new Map(catWindow.map((c) => [c.category, Number(c.t)]));
  const groupMap = new Map(costGroups.map((c) => [c.name, c.cost_group]));
  const topByCat = new Map<string, { concept: string; amount: number; date: string }[]>();
  for (const mv of topMoves) {
    if (Number(mv.rn) > 3) continue;
    if (!topByCat.has(mv.category)) topByCat.set(mv.category, []);
    topByCat.get(mv.category)!.push({ concept: mv.concept, amount: r2(Number(mv.amount)), date: mv.date });
  }
  // Varios meses: el promedio es de los periodos previos CON datos. Un periodo de 3 meses mira 9 meses atrás y
  // puede caer antes de que la sede tuviera datos; ese cero no es un gasto bajo, es que no había registros.
  const periodosConDatos = n === 1 ? 3 : Math.max(1, [h1, h2, h3].filter((h) => h.sales > 0 || h.grossExpenses > 0).length);
  const allCats = new Set([...catMonth.map((c) => c.category), ...windowMap.keys()]);
  const categories: CategoryMonth[] = [...allCats].map((cat) => ({
    category: cat,
    amount: r2(Number(catMonth.find((c) => c.category === cat)?.t ?? 0)),
    avg3m: r2((windowMap.get(cat) ?? 0) / periodosConDatos),
    costGroup: groupMap.get(cat) ?? null,
    topMovements: topByCat.get(cat) ?? [],
  }));

  // ── Presupuesto del mes (el rediseñado, 6-oct-2026): plan de la unidad contra lo real ──
  let budget: BudgetFact[];
  if (n === 1) {
    const plan = await presupuestoDeSede(bId, NOMBRE_SEDE[bId] ?? unit.name, month);
    budget = plan ? categoriasPresupuestadas(plan)
      .filter((c) => (c.presupuestado ?? 0) > 0)
      .map((c) => ({ category: c.categoria, budgetSoles: c.presupuestado!, spent: c.real, color: colorDe(c.semaforo) })) : [];
  } else {
    // Varios meses: se suma el presupuesto y lo gastado de cada mes con plan (meses enteros, sin repartir días).
    // El semáforo es el del presupuesto: más de 100% + tolerancia = rojo, más de 100% = ámbar.
    const planes = await Promise.all(mesesDelRango(month, hasta).map((m) => presupuestoDeSede(bId, NOMBRE_SEDE[bId] ?? unit.name, m)));
    const suma = new Map<string, { budgetSoles: number; spent: number }>();
    for (const plan of planes) {
      if (!plan) continue;
      for (const c of categoriasPresupuestadas(plan)) {
        if (!((c.presupuestado ?? 0) > 0)) continue;
        const acc = suma.get(c.categoria) ?? { budgetSoles: 0, spent: 0 };
        acc.budgetSoles += c.presupuestado!;
        acc.spent += c.real;
        suma.set(c.categoria, acc);
      }
    }
    budget = [...suma.entries()].map(([category, v]) => {
      const ejec = (v.spent / v.budgetSoles) * 100;
      return { category, budgetSoles: r2(v.budgetSoles), spent: r2(v.spent), color: ejec > 100 + TOLERANCIA_PCT ? "red" as const : ejec > 100 ? "yellow" as const : "green" as const };
    });
  }

  // ── CxC (solo la unidad propietaria del modelo actual) ──
  let receivables: UnitFacts["receivables"] = null;
  if (bId === RECEIVABLES_OWNER_UNIT) {
    const rc = (await db.execute(sql`
      SELECT fr.debtor_business_id AS debtor, (fr.amount_due - fr.amount_collected)::float AS pending,
             (CURRENT_DATE - e.date::date)::int AS days_old, b.name AS debtor_name
      FROM fonavi_receivables fr
      JOIN expenses e ON e.id = fr.expense_id
      JOIN businesses b ON b.id = fr.debtor_business_id
      WHERE fr.status <> 'collected'
    `)).rows as { debtor: number; pending: number; days_old: number; debtor_name: string }[];
    if (rc.length > 0) {
      const byDebtor = new Map<string, { pending: number; oldestDays: number }>();
      let total = 0, overdue = 0, oldest = 0;
      for (const row of rc) {
        const acc = byDebtor.get(row.debtor_name) ?? { pending: 0, oldestDays: 0 };
        acc.pending = r2(acc.pending + Number(row.pending));
        acc.oldestDays = Math.max(acc.oldestDays, row.days_old);
        byDebtor.set(row.debtor_name, acc);
        total += Number(row.pending);
        oldest = Math.max(oldest, row.days_old);
        if (row.days_old > 15) overdue += Number(row.pending);
      }
      receivables = {
        totalPending: r2(total), overdueAmount: r2(overdue), oldestDays: oldest,
        byDebtor: [...byDebtor.entries()].map(([name, v]) => ({ name, ...v })),
      };
    } else {
      receivables = { totalPending: 0, overdueAmount: 0, oldestDays: 0, byDebtor: [] };
    }
  }

  // ── Préstamos del socio (capacidad detectada por datos) ──
  const loan = (await db.execute(sql`
    SELECT
      (SELECT COUNT(*) FROM bank_income_items WHERE business_id = ${bId} AND is_special_loan = true)::int AS n,
      (COALESCE((SELECT SUM(amount) FROM bank_income_items WHERE business_id = ${bId} AND is_special_loan = true), 0)
       - COALESCE((SELECT SUM(amount) FROM expenses WHERE business_id = ${bId} AND is_special_loan = true), 0))::float AS p
  `)).rows[0] as { n: number; p: number };
  const partnerLoanPending = loan.n > 0 ? Math.max(0, r2(Number(loan.p))) : null;

  // ── Conciliación: último cuadre hasta el fin de mes ──
  const check = (await db.execute(sql`
    SELECT check_date::text AS d, difference::float AS diff FROM bank_real_checks
    WHERE business_id = ${bId} AND check_date <= ${end}
    ORDER BY check_date DESC LIMIT 1
  `)).rows[0] as { d: string; diff: number } | undefined;

  // ── Byte sales disponible en el mes ──
  const byteDaily = (await db.execute(sql`
    SELECT COUNT(*)::int AS n FROM byte_sales_daily
    WHERE business_id = ${bId} AND date >= ${start} AND date <= ${end}
  `)).rows[0] as { n: number };

  // ── Anexo ──
  const topExpenses = (await db.execute(sql`
    SELECT date::text AS date, category, concept,
           (CASE WHEN is_shared THEN COALESCE(atelier_amount, amount) ELSE amount END)::float AS amount
    FROM expenses e WHERE ${catFilter} AND e.date >= ${start} AND e.date <= ${end}
    ORDER BY amount DESC LIMIT 20
  `)).rows as { date: string; category: string; concept: string; amount: number }[];
  const counts = (await db.execute(sql`
    SELECT
      (SELECT COUNT(*) FROM bank_income_items WHERE business_id = ${bId} AND date >= ${start} AND date <= ${end} AND archived = false)::int AS incomes,
      (SELECT COUNT(*) FROM expenses WHERE business_id = ${bId} AND date >= ${start} AND date <= ${end} AND archived = false)::int AS expenses
  `)).rows[0] as { incomes: number; expenses: number };

  const liqEnd = await liquidityAt(bId, end);
  const liqPrevEnd = await liquidityAt(bId, monthBounds(sumarMeses(month, -1)).end);

  return {
    unit,
    capabilities: {
      receivables: receivables !== null,
      partnerLoans: partnerLoanPending !== null,
      budgets: budget.length > 0,
      byteSales: byteDaily.n > 0,
    },
    month,
    ...(n > 1 ? { monthTo: hasta, months: n } : {}),
    periodEnd: end,
    daysInMonth,
    current,
    history: [h3, h2, h1],
    categories,
    budget,
    liquidity: {
      bankEnd: liqEnd?.bank ?? 0,
      cashEnd: liqEnd?.cash ?? 0,
      startOfMonth: liqPrevEnd ? r2(liqPrevEnd.bank + liqPrevEnd.cash) : null,
      avgDailyExpense: r2(current.opExpenses / daysInMonth),
    },
    receivables,
    partnerLoanPending,
    reconciliation: {
      lastCheckDate: check?.d ?? null,
      lastCheckDiff: check ? r2(Number(check.diff)) : null,
      hasDiscrepancy: false, // la detección "en vivo" es del dashboard; aquí manda el último cuadre
    },
    annex: {
      topExpenses: topExpenses.map((t) => ({ ...t, amount: r2(Number(t.amount)) })),
      expensesByCategory: categories
        .filter((c) => c.amount > 0)
        .map((c) => ({ category: c.category, amount: c.amount, share: current.opExpenses > 0 ? r2((c.amount / current.opExpenses) * 100) : 0 }))
        .sort((a, b) => b.amount - a.amount),
      movementCounts: { incomes: counts.incomes, expenses: counts.expenses },
    },
  };
}

export async function getReportFacts(input: {
  scope: "unit" | "group";
  unitId?: number;
  month: string; // YYYY-MM (primer mes del periodo)
  /** Último mes del periodo (YYYY-MM). Sin él, o igual a `month`, el reporte es de un solo mes. */
  monthTo?: string;
}): Promise<ReportFacts> {
  const esMes = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
  if (!esMes(input.month)) {
    throw new Error("Mes inválido (formato YYYY-MM)");
  }
  const hasta = input.monthTo ?? input.month;
  if (!esMes(hasta) || hasta < input.month) throw new Error("El mes «Hasta» debe ser igual o posterior al mes «Desde».");
  const meses = mesesDelRango(input.month, hasta);
  if (meses.length > MAX_MESES_PERIODO) throw new Error(`El periodo puede tener hasta ${MAX_MESES_PERIODO} meses.`);
  // Permiso por SESIÓN, no por dónde estás parado. La regla vieja
  // ("grupo solo desde Atelier") era un proxy del rol del dueño de
  // cuando no existía el panel de Grupo; desde /grupo la cookie de
  // sede es la última visitada y esa regla rebotaba a la dirección.
  const full = await requireFullSession();
  let activeId: number | null = null;
  try {
    activeId = await activeBusinessId();
  } catch {
    // En /grupo sin cookie de sede no hay negocio activo — la sesión
    // completa no lo necesita (elige unidad explícita o grupo).
  }

  const allUnits = (await db.execute(sql`
    SELECT id, code, name FROM businesses WHERE active = true ORDER BY id
  `)).rows as BusinessUnitRef[];

  let scope: ReportScope;
  let unitRefs: BusinessUnitRef[];
  if (input.scope === "group") {
    if (!full) throw new Error("El reporte del grupo es solo para la dirección");
    scope = { kind: "group", units: allUnits };
    unitRefs = allUnits;
  } else {
    const unit = allUnits.find((u) => u.id === (input.unitId ?? activeId ?? -1));
    if (!unit) throw new Error("Unidad de negocio no encontrada");
    if (!full && unit.id !== activeId) {
      throw new Error("Solo puedes generar reportes de tu unidad activa");
    }
    scope = { kind: "unit", unit };
    unitRefs = [unit];
  }

  const units = await Promise.all(unitRefs.map((u) => collectUnitFacts(u, input.month, hasta)));

  // La cobertura va ANTES que cualquier conclusión: mide si el mes está
  // cargado entero. Un mes con ventas a medias y gastos completos
  // muestra una pérdida que no existe, y ese fue exactamente el reporte
  // de agosto que hizo dudar a Kelly de todo el sistema.
  // Varios meses: la cobertura se mide mes por mes (cada uno con su regla) y se junta.
  const todayISO = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const porMes = await Promise.all(meses.map(async (m) => evaluarCobertura({
    month: m,
    todayISO,
    sedes: await Promise.all(unitRefs.map((u) => coberturaDeUnidad(u, m))),
  })));
  const periodo: Periodo | undefined = meses.length > 1 ? { desde: input.month, hasta, meses: meses.length } : undefined;
  const cobertura = periodo ? combinarCobertura(porMes, etiquetaPeriodo(input.month, hasta)) : porMes[0];

  return {
    scope,
    month: periodo ? `${input.month}_${hasta}` : input.month,
    monthLabel: periodo ? etiquetaPeriodo(input.month, hasta) : monthLabelOf(input.month),
    ...(periodo ? { periodo } : {}),
    generatedAt: new Date().toISOString(),
    units,
    cobertura,
  };
}
