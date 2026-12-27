/**
 * La meta contra el año pasado, en la tarjeta de cada mes (23-dic-2026; en palabras desde el 27-dic-2026).
 *   · PorcentajeMeta: al lado de la meta. Con cierres, compara los mismos días y lo dice.
 *   · DetalleComparacion: dentro de «Ver detalle»: el % contra el mes completo, los días de atención o por qué no hay %.
 */

import type { AtencionMes, ComparacionVentas } from "@/lib/comparacion-ventas";
import { diaMes, nombreMes } from "./objetivos-formato";

export const aumento = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;

/** `contra`: con qué se compara cuando es el mes entero (ej. «en febrero de 2026»). */
export function PorcentajeMeta({ comparacion: k, contra, anioPasado = "" }: { comparacion: ComparacionVentas; contra: string; anioPasado?: string }) {
  const pct = k.tipo === "mes" || k.tipo === "mismos_dias" ? k.pct : null;
  if (pct === null) return <span className="text-xs font-medium text-gray-600">Sin comparación directa</span>;
  return (
    <span className="text-xs text-gray-600">
      <b className={`tabular-nums ${pct >= 0 ? "text-emerald-700" : "text-red-700"}`}>{aumento(pct)}</b>{" "}
      que {k.tipo === "mismos_dias" ? `en los mismos días de ${anioPasado}` : contra}
    </span>
  );
}

export function DetalleComparacion({ comparacion: k, atencion, mes }: { comparacion: ComparacionVentas; atencion: AtencionMes | null; mes: string }) {
  const ayuda = k.tipo === "sin_comparacion" ? k.motivo
    : k.tipo === "sin_base" ? `Para comparar faltan ventas diarias del año pasado: ${k.faltan.map(diaMes).join(", ")}.` : null;
  const secundario = k.tipo === "mismos_dias" || k.tipo === "sin_base" ? k.pctMesCompleto : null;
  if (!ayuda && secundario === null && !atencion) return null;
  return (
    <div className="space-y-0.5 text-gray-600">
      {secundario !== null && <p className="tabular-nums">{aumento(secundario)} vs mes completo</p>}
      {ayuda && <p>{ayuda}</p>}
      {atencion && <p>{nombreMes(mes)} {mes.slice(0, 4)}: {atencion.dias} {atencion.dias === 1 ? "día" : "días"} por {atencion.motivo}</p>}
    </div>
  );
}
