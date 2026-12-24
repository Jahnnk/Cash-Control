/**
 * Reportes anuales · LECTURA (servidor). Solo SELECT: descargar no cambia ningún dato.
 *
 * Dos partes. `leerBase` es ligera y alcanza para decir qué reportes salen completos (la pantalla). `leerMeses` lee mes
 * por mes las seis cifras y solo corre al descargar. Lo que el sistema ya calcula se pide a su dueño (carta, objetivos,
 * venta oficial, financiamientos); aquí no se repite ninguna cuenta.
 */

import { neon } from "@neondatabase/serverless";
import { getCarta, type ProductoCarta } from "@/app/actions/carta";
import { getObjetivosAnio, type ObjetivosAnio } from "@/app/actions/objetivos";
import { getPreciosVenta, type PreciosVenta } from "@/app/actions/recetas";
import { leerCatalogo } from "@/lib/catalogo-costos-sql";
import type { CierreSede } from "@/lib/comparacion-ventas";
import type { CostoPreparacion } from "@/lib/costos-preparaciones";
import { leerFinanciamientos } from "@/lib/financiamientos-sql";
import { leerFuentesVenta, type FuentesVentaDia } from "@/lib/kpis/ventas-loader";
import { metasEbitda } from "@/lib/metas-ebitda-sql";
import { metasDeVentas } from "@/lib/metas-ventas-sql";
import { leerPrestamosEntreSedes } from "@/lib/prestamos-entre-sedes-sql";
import { gastoPorCategoria, planDe, ventasPorMes } from "@/lib/presupuesto-datos";
import { leerConfigProfitFirst } from "@/lib/profit-first-config-sql";
import { regla33 } from "@/lib/regla-33";
import { cifrasDelGrupo, type CifrasSede } from "@/lib/seis-cifras";
import { cifrasDelMes, type DatosMesSede } from "@/lib/seis-cifras-mes";
import { leerDatosMesSede } from "@/lib/seis-cifras-sql";
import { ventasAnioPasadoManual, type VentaManual } from "@/lib/ventas-anio-pasado-sql";
import { conciliacionVentas } from "@/lib/ventas-conciliadas-sql";
import type { Compra } from "./compras";
import { finDelMes, mesesConDatos, sedesDe } from "./filtro";
import type { Partes } from "./gastos";
import type { HorasMes, Trabajador } from "./planilla";
import { INICIO_PRECIOS, MESES_PLAN, type Filtro, type Permisos } from "./tipos";
import type { CambioVenta, ProductoMes } from "./ventas";

const sql = neon(process.env.DATABASE_URL!);
const filas = <T,>(q: unknown) => q as Promise<T[]>;

export type Saldo = { businessId: number; fecha: string; cuenta: string; saldo: number };
export type ReporteDia = { businessId: number; date: string; pedidos: number | null; descuentos: number | null };
export type Plan = { businessId: number; mes: string } & Awaited<ReturnType<typeof planDe>>;

export type Base = {
  hoy: string;
  fuentes: Map<number, FuentesVentaDia>;
  reporteDia: ReporteDia[];
  cambios: (CambioVenta & { businessId: number })[];
  productos: ProductoMes[];
  /** Total de gastos por sede y mes, sumado por la base: sirve para comprobar la hoja 3. */
  gastosMes: { businessId: number; mes: string; n: number; total: number; ultimo: string }[];
  compras: Compra[];
  carta: ProductoCarta[];
  cargaCarta: Map<string, string>;
  atelier: CostoPreparacion[];
  atelierArchivadas: Set<string>;
  preciosAtelier: Record<string, PreciosVenta>;
  cambiosAtelier: Map<string, string>;
  trabajadores: Trabajador[];
  horas: HorasMes[];
  planes: Plan[];
  metasVenta: Set<string>;
  metasEbitda: Set<string>;
  saldos: Saldo[];
  deudas: Awaited<ReturnType<typeof leerFinanciamientos>>["deudas"];
  entreSedes: Awaited<ReturnType<typeof leerPrestamosEntreSedes>>;
  /** Lo que el socio le prestó a Atelier (Reportes → préstamos del socio). null = sin préstamos. */
  prestamoSocio: { prestado: number; devuelto: number } | null;
  cierres: CierreSede[];
  pausados: { businessId: number; fecha: string; motivo: string }[];
};

/** Un error de una acción reutilizada no se esconde: una hoja vacía por error parecería «sin datos». */
function oFalla<T extends { ok: boolean }>(r: T, que: string): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(`No se pudo leer ${que}.`);
  return r as Extract<T, { ok: true }>;
}

export async function leerBase(f: Filtro, permisos: Permisos, hoy: string): Promise<Base> {
  const ids = sedesDe(f).map((s) => s.id as number);
  const desde = `${f.desde}-01`, hasta = finDelMes(f.hasta);
  const nada = <T,>() => Promise.resolve([] as T[]);

  const [fuentes, reporteDia, cambios, productos, gastosMes, compras] = await Promise.all([
    Promise.all(ids.map(async (id) => [id, await leerFuentesVenta(sql as never, id, desde, hasta)] as const)),
    filas<ReporteDia>(sql`
      SELECT business_id AS "businessId", date::text AS date, pedidos::int AS pedidos, descuentos::float AS descuentos
      FROM byte_ventas_efectiva WHERE business_id = ANY(${ids}) AND date BETWEEN ${desde} AND ${hasta} AND COALESCE(source, 'import') = 'import'`),
    filas<CambioVenta & { businessId: number }>(sql`
      SELECT business_id AS "businessId", date::text AS date, venta_antes::float AS antes, venta_despues::float AS despues, creado_en::text AS "creadoEn"
      FROM venta_diaria_cambios WHERE business_id = ANY(${ids}) AND date BETWEEN ${desde} AND ${hasta} ORDER BY creado_en`),
    filas<ProductoMes>(sql`
      SELECT s.month AS mes, s.business_id AS "businessId", s.product_name_raw AS "nombreByte", p.name AS producto, p.category AS categoria,
             s.channel AS canal, s.units::float AS unidades, s.revenue::float AS venta
      FROM product_month_sales s LEFT JOIN products p ON p.id = s.product_id
      WHERE s.business_id = ANY(${ids}) AND s.month BETWEEN ${f.desde} AND ${f.hasta}
      ORDER BY s.month, s.business_id, s.revenue DESC, s.product_name_raw`),
    filas<Base["gastosMes"][number]>(sql`
      SELECT business_id AS "businessId", to_char(date, 'YYYY-MM') AS mes, COUNT(*)::int AS n, MAX(date)::text AS ultimo,
             SUM(CASE WHEN is_shared THEN COALESCE(atelier_amount, amount) ELSE amount END)::float AS total
      FROM expenses WHERE business_id = ANY(${ids}) AND archived = false AND date BETWEEN ${desde} AND ${hasta} AND date <= ${hoy}
      GROUP BY 1, 2`),
    // Solo compras reales: los precios cotizados (sin caja_item_id) no son una compra.
    filas<Compra>(sql`
      SELECT x.fecha::text AS fecha, x.sede_id AS "businessId", p.nombre AS insumo, v.nombre AS proveedor, x.cantidad::float AS cantidad, p.unidad, x.precio::float AS total
      FROM proveedor_precios x JOIN proveedor_productos p ON p.id = x.producto_id JOIN proveedores v ON v.id = x.proveedor_id
      WHERE x.caja_item_id IS NOT NULL AND (x.sede_id = ANY(${ids}) OR (x.sede_id IS NULL AND ${f.sede === null}::boolean))
        AND x.fecha >= LEAST(${desde}::date, ${`${INICIO_PRECIOS}-01`}::date)
      ORDER BY x.fecha, x.id`),
  ]);

  const [carta, precios, catalogo, carga, archivadas, cambiosAtelier] = await Promise.all([
    getCarta().then((r) => oFalla(r, "la carta").productos),
    getPreciosVenta().then((r) => oFalla(r, "los precios de Atelier").precios),
    leerCatalogo(sql, 1),
    filas<{ ref: string; el: string }>(sql`SELECT ref, (cargado_el AT TIME ZONE 'America/Lima')::date::text AS el FROM costos_carta WHERE cargado_el IS NOT NULL`),
    filas<{ ref: string }>(sql`SELECT ref FROM recetas_archivadas WHERE business_id = 1`),
    filas<{ ref: string; el: string }>(sql`
      SELECT ref, MAX((el AT TIME ZONE 'America/Lima')::date)::text AS el FROM (
        SELECT ref, actualizado_el AS el FROM precios_b2b
        UNION ALL SELECT ref, actualizado_el FROM precios_internos
        UNION ALL SELECT 'REC:' || id, actualizado_el FROM recetas_sistema WHERE business_id = 1
      ) x GROUP BY ref`),
  ]);

  const [trabajadores, horas, planes, metasVenta, ebitda, saldos, deudas, entreSedes, socio, cierres, pausados] = await Promise.all([
    permisos.planilla ? filas<Trabajador>(sql`
      SELECT id::text, dni, business_id AS "businessId", area AS cargo, jornada, horas_semanales::float AS "horasSemanales", created_at::text AS creado FROM staff`) : nada<Trabajador>(),
    permisos.planilla ? filas<HorasMes>(sql`
      SELECT dni, business_id AS "businessId", month AS mes, horas::float AS horas FROM staff_month_hours
      WHERE business_id = ANY(${ids}) AND month BETWEEN ${f.desde} AND ${f.hasta}`) : nada<HorasMes>(),
    permisos.metas ? Promise.all(ids.flatMap((businessId) => MESES_PLAN.map(async (mes) => ({ businessId, mes, ...(await planDe(businessId, mes)) })))) : nada<Plan>(),
    permisos.metas ? metasDeVentas(ids, MESES_PLAN) : new Map<string, unknown>(),
    permisos.metas ? metasEbitda(ids, MESES_PLAN).then((m) => m.metas) : new Map<string, number>(),
    permisos.cajaDeudas ? filas<Saldo>(sql`
      SELECT * FROM (
        SELECT business_id AS "businessId", fecha::text AS fecha, 'Banco' AS cuenta, banco::float AS saldo FROM sede_balances WHERE banco IS NOT NULL
        UNION ALL SELECT business_id, fecha::text, 'Caja (efectivo)', caja::float FROM sede_balances
        UNION ALL SELECT business_id, fecha::text, 'Fondos mutuos', saldo::float FROM fondos_mutuos_saldo
        UNION ALL SELECT business_id, date::text, 'Banco (cierre diario)', bank_balance_real::float FROM daily_records WHERE archived = false AND bank_balance_real IS NOT NULL
      ) x WHERE "businessId" = ANY(${ids}) AND fecha BETWEEN ${desde} AND ${hasta} ORDER BY fecha, "businessId", cuenta`) : nada<Saldo>(),
    permisos.cajaDeudas ? leerFinanciamientos(sql).then((r) => r.deudas.filter((d) => ids.includes(d.businessId))) : [],
    permisos.cajaDeudas && ids.includes(1) ? leerPrestamosEntreSedes(sql) : [],
    // Los mismos dos totales de getLoansSummary (acciones/loans), que solo responde con Atelier como sede activa.
    permisos.cajaDeudas && ids.includes(1) ? filas<{ prestado: number; devuelto: number }>(sql`
      SELECT (SELECT COALESCE(SUM(amount), 0)::float FROM bank_income_items WHERE business_id = 1 AND is_special_loan = true) AS prestado,
             (SELECT COALESCE(SUM(amount), 0)::float FROM expenses WHERE business_id = 1 AND is_special_loan = true) AS devuelto`) : nada<{ prestado: number; devuelto: number }>(),
    filas<CierreSede>(sql`SELECT business_id AS "businessId", desde::text AS desde, hasta::text AS hasta, motivo FROM cierres_sede WHERE business_id = ANY(${ids})`),
    filas<Base["pausados"][number]>(sql`SELECT business_id AS "businessId", fecha::text AS fecha, motivo FROM dias_no_operativos WHERE business_id = ANY(${ids})`),
  ]);

  return {
    hoy, fuentes: new Map(fuentes), reporteDia, cambios, productos, gastosMes, compras, carta, cargaCarta: new Map(carga.map((x) => [x.ref, x.el])),
    atelier: catalogo.efectivo, atelierArchivadas: new Set(archivadas.map((x) => x.ref)), preciosAtelier: precios,
    cambiosAtelier: new Map(cambiosAtelier.map((x) => [x.ref, x.el])), trabajadores, horas, planes,
    metasVenta: new Set(metasVenta.keys()), metasEbitda: new Set(ebitda.keys()), saldos, deudas, entreSedes,
    prestamoSocio: socio[0]?.prestado > 0 ? socio[0] : null, cierres, pausados,
  };
}

export type MesSede = {
  mes: string; businessId: number; sede: string; datos: DatosMesSede; cifras: CifrasSede;
  /** El EBITDA que muestra Reportes (regla 33-33-33). null = la pantalla no lo muestra. */
  ebitdaSistema: number | null;
};
export type Meses = {
  meses: MesSede[];
  /** EBITDA del grupo en pantalla, por mes (solo con las tres sedes). */
  ebitdaGrupo: Map<string, number | null>;
  partes: Map<string, Partes>;
  /** Venta mensual que muestran Metas y el bono: «sede|mes». */
  ventaMetas: Map<string, number>;
  /** Venta mensual escrita a mano en Objetivos: «sede|mes». */
  ventaManual: Map<string, VentaManual>;
  objetivos: ObjetivosAnio | null;
  /** Lo gastado y vendido en los meses del plan que ya empezaron: «sede|mes». */
  realPlan: Map<string, { gasto: Record<string, number>; venta: number | null }>;
};

export async function leerMeses(f: Filtro, permisos: Permisos, hoy: string): Promise<Meses> {
  const sedes = sedesDe(f), ids = sedes.map((s) => s.id as number);
  const lista = mesesConDatos(f, hoy);
  const { config } = await leerConfigProfitFirst(sql);
  const meses: MesSede[] = [];
  const ebitdaGrupo = new Map<string, number | null>();
  // De a un mes: son unas ocho consultas por sede y no hace falta pedirlas todas de golpe.
  for (const mes of lista) {
    const delMes = await Promise.all(sedes.map(async (s) => {
      const datos = await leerDatosMesSede(sql as never, s.id, s.nombre, mes, hoy);
      return { mes, businessId: s.id as number, sede: s.nombre as string, datos, cifras: cifrasDelMes(datos) };
    }));
    const cifras = delMes.map((x) => x.cifras);
    const enPantalla = regla33({ sedes: cifras, grupo: cifrasDelGrupo(cifras), config });
    for (const x of delMes) meses.push({ ...x, ebitdaSistema: enPantalla.find((r) => !r.esGrupo && r.etiqueta === x.sede)?.ebitda?.monto ?? null });
    if (f.sede === null) ebitdaGrupo.set(mes, enPantalla.find((r) => r.esGrupo)?.ebitda?.monto ?? null);
  }
  const desde = `${f.desde}-01`, hasta = finDelMes(f.hasta);
  const [compartidos, conciliadas, ventaManual, objetivos] = await Promise.all([
    filas<{ id: string } & Partes>(sql`
      SELECT id::text, atelier_amount::float AS atelier, fonavi_amount::float AS fonavi, centro_amount::float AS centro
      FROM expenses WHERE is_shared = true AND archived = false AND business_id = ANY(${ids}) AND date BETWEEN ${desde} AND ${hasta}`),
    Promise.all(ids.map(async (id) => [id, await conciliacionVentas(id, desde, hasta < hoy ? hasta : hoy)] as const)),
    permisos.metas ? ventasAnioPasadoManual(ids, lista) : new Map<string, VentaManual>(),
    permisos.metas ? getObjetivosAnio(Number(MESES_PLAN[0].slice(0, 4))).then((r) => oFalla(r, "los objetivos").data) : null,
  ]);
  const ventaMetas = new Map<string, number>();
  for (const [id, c] of conciliadas) for (const d of c?.dias ?? []) {
    const k = `${id}|${d.date.slice(0, 7)}`;
    if (d.totalVendido > 0) ventaMetas.set(k, Math.round(((ventaMetas.get(k) ?? 0) + d.totalVendido) * 100) / 100);
  }
  const realPlan: Meses["realPlan"] = new Map();
  if (permisos.metas) for (const mes of MESES_PLAN.filter((m) => `${m}-01` <= hoy)) for (const id of ids) {
    const fin = finDelMes(mes) < hoy ? finDelMes(mes) : hoy;
    const [g, v] = await Promise.all([gastoPorCategoria(id, `${mes}-01`, fin), ventasPorMes(id, `${mes}-01`, fin)]);
    realPlan.set(`${id}|${mes}`, { gasto: Object.fromEntries(g.map((x) => [x.categoria, x.monto])), venta: v.get(mes) ?? null });
  }
  return { meses, ebitdaGrupo, partes: new Map(compartidos.map(({ id, ...p }) => [id, p])), ventaMetas, ventaManual, objetivos, realPlan };
}
