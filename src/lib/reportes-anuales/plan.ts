/** Reportes anuales · hoja 9 (metas y presupuesto) y hoja 10 (deudas: próxima cuota). Puro. */

import { montoDe, type Linea } from "@/lib/presupuesto";
import { rubroDe } from "@/lib/seis-cifras";
import { finDelMes } from "./filtro";
import { r2, sumar } from "./tipos";

/** ¿Esta línea del presupuesto entra en el EBITDA? (la misma regla que los gastos: ni deudas, ni inversión, ni impuestos). */
export const entraEnEbitda = (categoria: string) => ["costos", "gastos"].includes(rubroDe(categoria));

export type FilaPresupuesto = { categoria: string; entra: boolean; presupuestado: number | null; gastado: number | null; saldo: number | null };

/** Una fila por categoría. `real` = null cuando el mes todavía no empieza (vacío, no cero). */
export function filasPresupuesto(lineas: Linea[], ventaBase: number | null, real: Record<string, number> | null): FilaPresupuesto[] {
  const presupuestadas = lineas.map((l) => l.categoria);
  const fuera = Object.keys(real ?? {}).filter((c) => !presupuestadas.includes(c));
  return [...lineas.map((l) => ({ categoria: l.categoria, p: montoDe(l, ventaBase) })), ...fuera.map((categoria) => ({ categoria, p: null }))].map(({ categoria, p }) => {
    const gastado = real ? r2(real[categoria] ?? 0) : null;
    return { categoria, entra: entraEnEbitda(categoria), presupuestado: p, gastado, saldo: p !== null && gastado !== null ? r2(p - gastado) : null };
  });
}

/** Gasto máximo = meta × (1 − EBITDA objetivo). Diferencia positiva = el presupuesto cabe; negativa = se pasa. */
export function compararConEbitda(meta: number | null, ebitdaPct: number | null, filas: FilaPresupuesto[]): { maximo: number | null; presupuesto: number | null; diferencia: number | null } {
  const maximo = meta !== null && ebitdaPct !== null ? r2(meta * (1 - ebitdaPct / 100)) : null;
  const montos = filas.filter((f) => f.entra && f.presupuestado !== null).map((f) => f.presupuestado!);
  const presupuesto = montos.length > 0 ? sumar(montos) : null;
  return { maximo, presupuesto, diferencia: maximo !== null && presupuesto !== null ? r2(maximo - presupuesto) : null };
}

const enMes = (mes: string, dia: number) => `${mes}-${String(Math.min(dia, Number(finDelMes(mes).slice(8)))).padStart(2, "0")}`;

/** La próxima fecha de pago por calendario, desde hoy (o desde que empieza la deuda). null = sin día de pago o ya pagada. */
export function proximaCuota(d: { diaPago: number | null; desde: string | null; terminaEn: string | null; saldado: boolean }, hoy: string): string | null {
  if (d.saldado || !d.diaPago) return null;
  const inicio = d.desde && d.desde > hoy ? d.desde : hoy;
  let mes = inicio.slice(0, 7);
  if (enMes(mes, d.diaPago) < inicio) {
    const [y, m] = mes.split("-").map(Number);
    mes = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  }
  return d.terminaEn && mes > d.terminaEn ? null : enMes(mes, d.diaPago);
}
export const fechaFinal = (d: { diaPago: number | null; terminaEn: string | null }) => (d.terminaEn ? (d.diaPago ? enMes(d.terminaEn, d.diaPago) : finDelMes(d.terminaEn)) : null);
