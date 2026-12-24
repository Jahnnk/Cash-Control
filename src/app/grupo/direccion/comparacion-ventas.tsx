/**
 * El porcentaje de la meta contra el año pasado, en la tarjeta de cada mes (23-dic-2026).
 *   · PorcentajeMeta: la ficha verde o roja. Con cierres, compara los mismos días y lo dice.
 *   · DetalleComparacion: debajo, en gris: el % contra el mes completo, los días de atención o por qué no hay %.
 */

import type { AtencionMes, ComparacionVentas } from "@/lib/comparacion-ventas";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
export const aumento = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
export const claseAumento = (n: number) =>
  `rounded-md px-1.5 py-0.5 text-xs font-semibold ${n >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`;

/** `editable`: el lápiz. Solo se muestra si hay una base con que calcular la meta. */
export function PorcentajeMeta({ comparacion: k, editable }: { comparacion: ComparacionVentas; editable?: React.ReactNode }) {
  if (k.tipo === "sin_comparacion" || k.tipo === "sin_base") return null;
  if (k.pct === null) return <span className="text-xs text-gray-400" title="Sin venta del año pasado para comparar">—</span>;
  return (
    <div className="col-span-2 flex items-center gap-1.5 2xl:col-span-1 2xl:block 2xl:text-right">
      {editable ?? <span className={`inline-block tabular-nums ${claseAumento(k.pct)}`}>{k.pct >= 0 ? "↑" : "↓"} {aumento(k.pct)}</span>}
      {k.tipo === "mismos_dias" && <p className="whitespace-nowrap text-[10px] 2xl:mt-0.5 text-gray-600">mismos días</p>}
    </div>
  );
}

/** «2026-01-09» → «9/1». */
const diaMes = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;

export function DetalleComparacion({ comparacion: k, atencion, mes }: { comparacion: ComparacionVentas; atencion: AtencionMes | null; mes: string }) {
  const etiqueta = k.tipo === "sin_comparacion" ? "Sin comparación directa" : k.tipo === "sin_base" ? "Sin base comparable" : null;
  const ayuda = k.tipo === "sin_comparacion" ? k.motivo
    : k.tipo === "sin_base" ? `Faltan ventas diarias: ${k.faltan.map(diaMes).join(", ")}.` : null;
  const secundario = k.tipo === "mismos_dias" || k.tipo === "sin_base" ? k.pctMesCompleto : null;
  if (!etiqueta && secundario === null && !atencion) return null;
  return (
    <div className="mt-1 space-y-0.5 text-[10px] leading-snug text-gray-500">
      {secundario !== null && <p className="tabular-nums 2xl:text-right">{aumento(secundario)} vs mes completo</p>}
      {etiqueta && <p><span className="inline-block rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-600" title={ayuda ?? undefined}>{etiqueta}</span></p>}
      {ayuda && <p>{ayuda}</p>}
      {atencion && <p className="text-[11px] text-gray-600">{nombreMes(mes)}: {atencion.dias} {atencion.dias === 1 ? "día" : "días"} por {atencion.motivo}</p>}
    </div>
  );
}
