/**
 * Gastos del mes · cálculo PURO (pedido de Jahnn, 8-dic-2026: «ver de manera muy simple y visual los gastos mensuales,
 * por categoría, y los préstamos u obligaciones de cada sede por mes»). Reemplaza la vista del Presupuesto.
 *
 * No calcula nada nuevo: ordena las filas que ya arma lib/presupuesto.ts (presupuesto contra real) en tres bloques.
 *   · Variables: las categorías que suben con la venta (tipo Variable de la lista única).
 *   · Fijos: el resto de la operación (planilla, alquiler, servicios…).
 *   · Préstamos y obligaciones: el bloque Deudas, con el detalle de cada ficha de financiamientos.
 * Inversión y Ahorro y socios van en una línea aparte: no son gasto de la operación.
 */

import { modoPorDefecto, type FilaArea, type FilaCategoria, type FilaPresupuesto, type Semaforo } from "./presupuesto";
import type { EstadoFinanciamiento, PagoDeuda } from "./financiamientos";

export type TotalBloque = { presupuestado: number | null; real: number; ejecucion: number | null; semaforo: Semaforo };
export type BloquesGasto = {
  variables: FilaCategoria[];
  fijos: FilaCategoria[];
  prestamos: FilaCategoria[];
  totales: { variables: TotalBloque; fijos: TotalBloque; prestamos: TotalBloque };
  /** Fuera de la operación: no se mezcla con los gastos. */
  inversion: number;
  ahorro: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Total de un bloque: suma lo presupuestado y lo real; el color lo pone el peor caso del bloque. */
export function totalDe(filas: FilaPresupuesto[]): TotalBloque {
  const conPlan = filas.filter((f) => f.presupuestado !== null);
  const presupuestado = conPlan.length ? r2(conPlan.reduce((t, f) => t + (f.presupuestado ?? 0), 0)) : null;
  const real = r2(filas.reduce((t, f) => t + f.real, 0));
  const ejecucion = presupuestado && presupuestado > 0 ? Math.round((real / presupuestado) * 1000) / 10 : null;
  const orden: Semaforo[] = ["rojo", "ambar", "sin-plan", "verde", "neutro"];
  const semaforo = orden.find((s) => filas.some((f) => f.semaforo === s)) ?? "neutro";
  return { presupuestado, real, ejecucion, semaforo };
}

const porMonto = (a: FilaCategoria, b: FilaCategoria) => Math.max(b.presupuestado ?? 0, b.real) - Math.max(a.presupuestado ?? 0, a.real);

/** Las áreas del presupuesto (de una sede o de la empresa) en los tres bloques. */
export function bloquesDeGasto(areas: FilaArea[]): BloquesGasto {
  const operacion = areas.filter((a) => a.area.bloque === "operacion").flatMap((a) => a.categorias);
  const variables = operacion.filter((c) => modoPorDefecto(c.categoria) === "pct").sort(porMonto);
  const fijos = operacion.filter((c) => modoPorDefecto(c.categoria) !== "pct").sort(porMonto);
  const prestamos = areas.filter((a) => a.area.bloque === "deudas").flatMap((a) => a.categorias).sort(porMonto);
  const suma = (bloque: string) => r2(areas.filter((a) => a.area.bloque === bloque).reduce((t, a) => t + a.real, 0));
  return {
    variables, fijos, prestamos,
    totales: { variables: totalDe(variables), fijos: totalDe(fijos), prestamos: totalDe(prestamos) },
    inversion: suma("inversion"), ahorro: suma("ahorro"),
  };
}

export type DeudaDelMes = {
  id: number; nombre: string; sede: string; acreedor: string | null;
  /** La cuota que toca (null si no se sabe). */
  cuota: number | null;
  /** Lo pagado en el mes. */
  pagado: number;
  saldo: number | null; terminaEn: string | null;
};

/** Las deudas que tocan en un mes (empezaron y no terminaron), de las sedes pedidas, con lo pagado ese mes. */
export function deudasDelMes(deudas: EstadoFinanciamiento[], mes: string, sedes: number[]): DeudaDelMes[] {
  return deudas
    .filter((d) => sedes.includes(d.businessId))
    .filter((d) => (!d.desde || d.desde.slice(0, 7) <= mes) && (!d.terminaEn || d.terminaEn >= mes))
    .map((d) => ({
      id: d.id, nombre: d.nombre, sede: d.sede, acreedor: d.acreedor, cuota: d.cuota,
      pagado: d.pagadoPorMes[mes] ?? 0, saldo: d.saldo, terminaEn: d.terminaEn,
    }))
    .sort((a, b) => (b.cuota ?? 0) - (a.cuota ?? 0));
}

/** Pagos de deudas del mes que no son de ninguna ficha (un préstamo que no está registrado). */
export function pagosSinFicha(sinDeuda: PagoDeuda[], mes: string, sedes: number[]): number {
  return r2(sinDeuda.filter((p) => sedes.includes(p.businessId) && p.fecha.slice(0, 7) === mes).reduce((t, p) => t + p.monto, 0));
}
