/** Reportes anuales · qué reportes salen completos y por qué no. Puro: lo usan la pantalla y la hoja Léeme. */

import type { Base } from "./leer";
import type { FilaCosto } from "./costos";
import { mesesConDatos, sedesDe } from "./filtro";
import { ddmm, INICIO_PRECIOS, MESES_PLAN, type Estado, type EstadoReporte, type Filtro, type Permisos } from "./tipos";

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
export const mesCorto = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

/** Junta meses seguidos: «ene–mar 2026, jun 2026». */
export function rangos(meses: string[]): string {
  const n = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  const grupos: string[][] = [];
  for (const m of [...meses].sort()) {
    const g = grupos.at(-1);
    if (g && n(m) === n(g.at(-1)!) + 1) g.push(m); else grupos.push([m]);
  }
  return grupos.map((g) => (g.length === 1 ? mesCorto(g[0]) : g[0].slice(0, 4) === g.at(-1)!.slice(0, 4) ? `${mesCorto(g[0]).slice(0, 3)}–${mesCorto(g.at(-1)!)}` : `${mesCorto(g[0])}–${mesCorto(g.at(-1)!)}`)).join(", ");
}

/** «Falta Atelier (ene–mar 2026) y Fonavi (ene 2026)», o "" si no falta nada. `hay` = «sede|mes». */
export function loQueFalta(sedes: readonly { id: number; nombre: string }[], meses: string[], hay: Set<string>): string {
  const partes = sedes.flatMap((s) => {
    const sin = meses.filter((m) => !hay.has(`${s.id}|${m}`));
    return sin.length ? [`${s.nombre} (${rangos(sin)})`] : [];
  });
  return partes.length ? `Falta ${partes.join(", ")}.` : "";
}

export const mesesConVenta = (b: Base) => new Set([...b.fuentes].flatMap(([id, f]) => [...f.byte, ...f.kelly, ...f.registro].map((x) => `${id}|${x.date.slice(0, 7)}`)));

export function estadosDe(b: Base, f: Filtro, permisos: Permisos, costos: FilaCosto[]): EstadoReporte[] {
  const sedes = sedesDe(f), meses = mesesConDatos(f, b.hoy), actual = b.hoy.slice(0, 7);
  const enCurso = meses.includes(actual) ? `El mes de ${mesCorto(actual)} todavía no termina.` : "";
  const ventas = mesesConVenta(b);
  const gastos = new Set(b.gastosMes.map((x) => `${x.businessId}|${x.mes}`));
  const productos = new Set(b.productos.map((x) => `${x.businessId}|${x.mes}`));
  const de = (clave: EstadoReporte["clave"], nombre: string, hay: boolean, motivos: string[]): EstadoReporte => {
    const xs = motivos.filter(Boolean);
    const estado: Estado = !hay ? "Sin datos" : xs.length ? "Incompleto" : "Completo";
    return { clave, nombre, estado, motivo: xs.join(" ") || (hay ? "" : "No hay registros con estos filtros.") };
  };
  const sinPermiso = (clave: EstadoReporte["clave"], nombre: string): EstadoReporte => ({ clave, nombre, estado: "Sin permiso", motivo: "Tu usuario no ve esta información en el sistema, así que no va en el archivo." });

  const ultimoGasto = sedes.flatMap((s) => { const u = b.gastosMes.find((x) => x.businessId === s.id && x.mes === actual)?.ultimo; return u ? [`${s.nombre} ${ddmm(u).slice(0, 5)}`] : []; });
  const faltaVenta = loQueFalta(sedes, meses, ventas), faltaGasto = loQueFalta(sedes, meses, gastos);
  const ambos = new Set([...ventas].filter((k) => gastos.has(k)));

  const conCantidad = b.compras.filter((c) => c.fecha >= `${f.desde}-01` && c.fecha.slice(0, 7) <= f.hasta).map((c) => c.fecha).sort();
  const compraGasto = b.gastosMes.length > 0;
  const comprasPrecio = b.compras.filter((c) => c.fecha >= `${INICIO_PRECIOS}-01`);
  const primera = comprasPrecio.map((c) => c.fecha).sort()[0];

  const sinCosto = costos.filter((c) => c.activo && c.costoInsumos === null).length;
  const planillaMeses = [...new Set(b.horas.map((h) => h.mes))];
  const sinTrabajadores = sedes.filter((s) => !b.trabajadores.some((t) => t.businessId === s.id)).map((s) => s.nombre);

  const claves = sedes.flatMap((s) => MESES_PLAN.map((m) => `${s.id}|${m}`));
  const sinPlan = claves.filter((k) => !b.planes.some((p) => `${p.businessId}|${p.mes}` === k && p.lineas.length > 0)).length;
  const sinAprobar = b.planes.filter((p) => p.lineas.length > 0 && !p.cab?.aprobadoEl).length;
  const sinMeta = claves.filter((k) => !b.metasVenta.has(k) || !b.metasEbitda.has(k)).length;

  const desdeSaldo = sedes.map((s) => ({ s, d: b.saldos.filter((x) => x.businessId === s.id).map((x) => x.fecha).sort()[0] }));
  const deudasMal = b.deudas.filter((d) => d.cuota === null || d.saldo === null || !d.acreedor).length;

  return [
    de("ventas", "Ventas diarias", ventas.size > 0, [faltaVenta, enCurso]),
    de("productos", "Ventas por producto", b.productos.length > 0, [loQueFalta(sedes, meses, productos), enCurso]),
    de("gastos", "Gastos", b.gastosMes.length > 0, [faltaGasto, enCurso && ultimoGasto.length ? `${enCurso.slice(0, -1)}: gastos hasta ${ultimoGasto.join(", ")}.` : enCurso]),
    de("resultado", "Resultado mensual", ambos.size > 0, [loQueFalta(sedes, meses, ambos), enCurso]),
    de("compras", "Compras de insumos", conCantidad.length > 0 || compraGasto, [
      conCantidad.length ? `Cantidad y precio por unidad solo del ${ddmm(conCantidad[0])} al ${ddmm(conCantidad.at(-1)!)}; lo demás tiene solo el monto.` : "Solo hay montos, sin cantidad ni precio por unidad."]),
    de("precios", "Cambio de precio de insumos", comprasPrecio.length > 0, [primera && !primera.startsWith(INICIO_PRECIOS) ? `No hay compras con cantidad en ${mesCorto(INICIO_PRECIOS)}: se compara desde el ${ddmm(primera)}.` : ""]),
    de("costos", "Costos y precios de productos", costos.length > 0, [sinCosto ? `${sinCosto} productos activos sin costo.` : ""]),
    permisos.planilla ? de("planilla", "Planilla", b.horas.length > 0, [
      "Cash Control no guarda sueldo, régimen, asignación familiar, descuentos ni EsSalud por trabajador.",
      planillaMeses.length ? `Solo hay horas de ${rangos(planillaMeses)}.` : "", sinTrabajadores.length ? `Sin trabajadores registrados en ${sinTrabajadores.join(" y ")}.` : ""]) : sinPermiso("planilla", "Planilla"),
    permisos.metas ? de("metas", "Metas y presupuesto (ene–mar 2027)", b.planes.some((p) => p.lineas.length > 0) || b.metasVenta.size > 0, [
      sinMeta ? `Faltan ${sinMeta} metas de sede y mes.` : "", sinPlan ? `Faltan ${sinPlan} presupuestos de sede y mes.` : "", sinAprobar ? `${sinAprobar} presupuestos están en borrador, sin aprobar.` : ""]) : sinPermiso("metas", "Metas y presupuesto (ene–mar 2027)"),
    permisos.cajaDeudas ? de("caja", "Caja y deudas", b.saldos.length > 0 || b.deudas.length > 0, [
      `Los saldos se anotan de vez en cuando, no cada día: ${desdeSaldo.map((x) => `${x.s.nombre} ${x.d ? `desde ${ddmm(x.d)}` : "sin saldos"}`).join(", ")}.`,
      deudasMal ? `${deudasMal} deudas con algún dato por completar.` : ""]) : sinPermiso("caja", "Caja y deudas"),
    { clave: "control", nombre: "Control", estado: "Completo", motivo: "Nueve revisiones automáticas de los datos. Salen en el Excel." },
  ];
}
