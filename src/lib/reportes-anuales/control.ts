/** Reportes anuales · hoja 11 (Control): las nueve revisiones, una fila por sede y mes. Puro. */

import { ddmm, r2, soles, sumar } from "./tipos";
import { SIN_CLASIFICAR, type FilaGasto } from "./gastos";

export type FilaControl = { sede: string; mes: string; revision: string; resultado: "OK" | "Revisar"; diferencia: number | null; detalle: string };

const fila = (sede: string, mes: string, revision: string, bien: boolean, diferencia: number | null, detalle: string): FilaControl =>
  ({ sede, mes, revision, resultado: bien ? "OK" : "Revisar", diferencia, detalle });
const lista = (xs: string[], max = 12) => (xs.length <= max ? xs.join(", ") : `${xs.slice(0, max).join(", ")} y ${xs.length - max} más`);

/** 1. La suma de los días contra una cifra mensual del sistema. */
export function controlVentaMensual(sede: string, mes: string, diaria: number | null, sistema: number | null, donde: string): FilaControl {
  const rev = `1. Ventas diarias = venta mensual (${donde})`;
  if (diaria === null && sistema === null) return fila(sede, mes, rev, false, null, "No hay ventas en ninguno de los dos lados.");
  if (diaria === null) return fila(sede, mes, rev, false, r2(-sistema!), `El sistema muestra ${soles(sistema!)}, pero no hay ventas día por día.`);
  const dif = r2(diaria - (sistema ?? 0));
  return fila(sede, mes, rev, Math.abs(dif) < 0.01, dif, Math.abs(dif) < 0.01 ? "" : `Días: ${soles(diaria)}. Sistema: ${sistema === null ? "sin dato" : soles(sistema)}.`);
}

/** 2. Productos contra la venta del mes: hasta 5% de diferencia es normal. */
export const TOLERANCIA_PRODUCTOS = 0.05;
export function controlProductos(sede: string, mes: string, productos: number | null, ventas: number | null): FilaControl {
  const rev = "2. Ventas por producto ≈ venta mensual (hasta 5%)";
  if (productos === null) return fila(sede, mes, rev, false, null, "No hay ventas por producto de este mes.");
  if (ventas === null || ventas <= 0) return fila(sede, mes, rev, false, productos, "Hay productos vendidos, pero no hay venta diaria.");
  const dif = r2(productos - ventas), pct = dif / ventas;
  return fila(sede, mes, rev, Math.abs(pct) <= TOLERANCIA_PRODUCTOS, dif, `Productos: ${soles(productos)}. Venta: ${soles(ventas)}. Diferencia: ${(pct * 100).toFixed(1)}%.`);
}

/** 3. La hoja de gastos (sin las devoluciones, que no son movimientos de gasto) contra el total leído aparte de la base. */
export function controlGastos(sede: string, mes: string, filas: FilaGasto[], totalBase: number): FilaControl {
  const porCategoria = new Map<string, number[]>();
  for (const f of filas) if (!f.devolucion) porCategoria.set(f.categoria, [...(porCategoria.get(f.categoria) ?? []), f.monto]);
  const suma = sumar([...porCategoria.values()].map((xs) => sumar(xs)));
  const dif = r2(suma - totalBase);
  return fila(sede, mes, "3. Gastos por categoría = total de gastos", Math.abs(dif) < 0.01, dif, `${porCategoria.size} categorías.`);
}

/** 4. Días sin venta, separando los que tienen motivo (local cerrado) de los que no. */
export function controlDias(p: { sede: string; mes: string; dias: string[]; conVenta: Set<string>; cerrados: Map<string, string>; esperados: number[] }): FilaControl {
  const rev = "4. Días sin venta registrada";
  const sin = p.dias.filter((d) => !p.conVenta.has(d));
  if (p.dias.length > 0 && sin.length === p.dias.length) return fila(p.sede, p.mes, rev, false, sin.length, "No hay ventas diarias en todo el mes.");
  const explicado = (d: string) => p.cerrados.has(d) || !p.esperados.includes(new Date(`${d}T12:00:00Z`).getUTCDay());
  const raros = sin.filter((d) => !explicado(d)), normales = sin.filter(explicado);
  const detalle = [
    raros.length ? `Sin motivo registrado: ${lista(raros.map(ddmm), 31)}.` : "",
    normales.length ? `Con motivo (local cerrado o domingo libre): ${lista(normales.map(ddmm), 31)}.` : "",
  ].filter(Boolean).join(" ");
  return fila(p.sede, p.mes, rev, raros.length === 0, sin.length, detalle);
}

/**
 * 5. Posibles duplicados: misma sede, fecha, proveedor y monto. Sin proveedor se compara la descripción; en planilla
 * no se puede (el archivo no lleva nombres, y dos sueldos iguales el mismo día son normales).
 */
export function controlDuplicados(sede: string, mes: string, filas: FilaGasto[]): FilaControl[] {
  const rev = "5. Posibles gastos duplicados";
  const grupos = new Map<string, FilaGasto[]>();
  for (const f of filas) {
    const quien = f.proveedor ?? f.descripcion;
    if (f.devolucion || f.categoria === "PLANILLA" || !quien || f.monto <= 0) continue;
    const k = `${f.fecha}|${quien.trim().toUpperCase()}|${f.monto.toFixed(2)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), f]);
  }
  const dobles = [...grupos.values()].filter((g) => g.length > 1);
  if (dobles.length === 0) return [fila(sede, mes, rev, true, 0, "")];
  // Dos deliverys del mismo monto en un día son normales; el mismo texto dos veces, no tanto. Se dice para saber por dónde empezar.
  const textos = (g: FilaGasto[]) => new Set(g.map((x) => (x.descripcion ?? "").trim().toUpperCase().replace(/\s+/g, " ")));
  return dobles.map((g) => fila(sede, mes, rev, false, r2(g[0].monto * (g.length - 1)),
    `${textos(g).size < g.length ? "Descripción repetida" : "Descripciones distintas"}. ${g.length} gastos de ${soles(g[0].monto)} el ${ddmm(g[0].fecha)}: ${lista(g.map((x) => x.descripcion ?? x.categoria), 4)}.`));
}

/** 6. Gastos sin clasificar. */
export function controlSinClasificar(sede: string, mes: string, filas: FilaGasto[]): FilaControl {
  const xs = filas.filter((f) => f.tipo === SIN_CLASIFICAR);
  return fila(sede, mes, "6. Gastos sin clasificar", xs.length === 0, sumar(xs.map((x) => x.monto)), xs.length ? `${xs.length} movimientos en ${lista([...new Set(xs.map((x) => x.categoria))])}.` : "");
}

/** 7. Meses con una sola pata. */
export function controlMesCompleto(sede: string, mes: string, ventas: number | null, gastos: number, ultimoGasto: string | null, enCurso: boolean): FilaControl {
  const rev = "7. El mes tiene ventas y gastos";
  if (ventas === null && gastos === 0) return fila(sede, mes, rev, false, null, "No hay ventas ni gastos.");
  if (ventas === null) return fila(sede, mes, rev, false, null, "Hay gastos, pero no hay ventas.");
  if (gastos === 0) return fila(sede, mes, rev, false, null, "Hay ventas, pero no hay gastos.");
  return fila(sede, mes, rev, true, null, enCurso && ultimoGasto ? `Mes en curso: gastos hasta el ${ddmm(ultimoGasto)}.` : "");
}

/** 8. Productos activos sin costo o que no dejan nada. */
export function controlCostos(xs: { producto: string; problema: string; diferencia: number | null }[]): FilaControl[] {
  const rev = "8. Productos activos sin costo o con costo ≥ precio";
  return xs.length === 0 ? [fila("", "", rev, true, 0, "")] : xs.map((x) => fila("", "", rev, false, x.diferencia === null ? null : r2(x.diferencia), `${x.producto}: ${x.problema}.`));
}

/** 9. El presupuesto cabe en lo que deja gastar el EBITDA objetivo. */
export function controlPresupuesto(sede: string, mes: string, c: { maximo: number | null; presupuesto: number | null; diferencia: number | null }): FilaControl {
  const rev = "9. Presupuesto ≤ gasto permitido por el EBITDA objetivo";
  if (c.diferencia === null) return fila(sede, mes, rev, false, null, "Falta la meta, el EBITDA objetivo o el presupuesto.");
  return fila(sede, mes, rev, c.diferencia >= 0, r2(-c.diferencia), `Permitido: ${soles(c.maximo!)}. Presupuesto: ${soles(c.presupuesto!)}.`);
}
