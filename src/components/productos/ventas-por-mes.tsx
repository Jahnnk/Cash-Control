"use client";

/**
 * Ventas de un producto mes a mes (ficha única, pedido de Jahnn 10-dic-2026): el último mes, 3 o 6 meses cerrados,
 * por sede, en unidades por semana (así un mes a medias se compara con uno entero). Compara el promedio con el de
 * los meses de antes del mismo largo. Datos: getMenuDeProducto → historial (la misma serie que usa la matriz).
 */

import { useState } from "react";
import type { MenuDeProducto } from "@/app/actions/productos-panorama";
import { Segmentado } from "@/components/productos/ui";

type Historial = MenuDeProducto["historial"];
const PERIODOS = [{ valor: 1, etiqueta: "Último mes" }, { valor: 3, etiqueta: "3 meses" }, { valor: 6, etiqueta: "6 meses" }];
const un = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1));
const nombreMes = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mm - 1, 15)).toLocaleDateString("es-PE", { month: "short", year: "numeric", timeZone: "UTC" }).replace(".", "");
};

/** Unidades por semana de la sede elegida ("0" = las dos juntas). */
const delMes = (h: Historial[number], sede: "0" | "2" | "3") =>
  h.sedes.filter((s) => sede === "0" || String(s.businessId) === sede).reduce((t, s) => t + s.porSemana, 0);
const promedio = (xs: number[]) => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function VentasPorMes({ historial, sede }: { historial: Historial; sede: "0" | "2" | "3" }) {
  const [n, setN] = useState(3);
  const cerrados = historial.filter((h) => h.completo);
  const enCurso = historial.find((h) => !h.completo) ?? null;
  const elegidos = cerrados.slice(-n);
  const antes = cerrados.slice(-2 * n, -n);
  const prom = promedio(elegidos.map((h) => delMes(h, sede)));
  const promAntes = antes.length === n ? promedio(antes.map((h) => delMes(h, sede))) : null;
  const cambio = prom != null && promAntes != null && promAntes > 0 ? (prom - promAntes) / promAntes : null;
  const filas = [...(enCurso ? [enCurso] : []), ...[...elegidos].reverse()];
  const tope = Math.max(0.1, ...filas.map((h) => delMes(h, sede)));
  const columnas = sede === "0" ? (historial[0]?.sedes ?? []) : [];

  return (
    <div className="space-y-2 rounded-lg bg-gray-50 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmentado tamano="sm" opciones={PERIODOS} valor={n} onChange={setN} />
        {prom != null && (
          <p className="text-xs text-gray-700">
            Promedio: <b className="text-gray-900">{un(prom)} por semana</b>
            {cambio != null && (
              <span className={Math.abs(cambio) < 0.05 ? "text-gray-500" : cambio > 0 ? "text-emerald-700" : "text-red-700"}>
                {" "}· {cambio > 0 ? "+" : ""}{Math.round(cambio * 100)}% frente a {n === 1 ? "el mes anterior" : `los ${n} meses anteriores`}
              </span>
            )}
          </p>
        )}
      </div>
      {elegidos.length < n && <p className="text-[11px] text-amber-700">Solo hay {elegidos.length} {elegidos.length === 1 ? "mes cerrado" : "meses cerrados"} con ventas.</p>}
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] uppercase text-gray-500">
            <th className="py-1 text-left font-medium">Mes</th>
            {columnas.map((c) => <th key={c.businessId} className="py-1 text-right font-medium">{c.sede}</th>)}
            <th className="py-1 pl-2 text-left font-medium">{sede === "0" ? "Juntas" : "Por semana"}</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((h) => {
            const total = delMes(h, sede);
            return (
              <tr key={h.mes} className={`border-t border-gray-200/70 ${h.completo ? "" : "text-gray-500"}`}>
                <td className="py-1 pr-2 whitespace-nowrap">{nombreMes(h.mes)}{h.completo ? "" : " · va a medias"}</td>
                {columnas.map((c) => (
                  <td key={c.businessId} className="py-1 text-right tabular-nums">{un(h.sedes.find((x) => x.businessId === c.businessId)?.porSemana ?? 0)}</td>
                ))}
                <td className="py-1 pl-2">
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 max-w-[160px] rounded-full bg-gray-200">
                      <div className={`h-2 rounded-full ${h.completo ? "bg-[#098B5F]" : "bg-[#098B5F]/40"}`} style={{ width: `${Math.round((total / tope) * 100)}%` }} />
                    </div>
                    <span className="w-8 text-right font-medium tabular-nums text-gray-900">{un(total)}</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-[11px] text-gray-500">Unidades por semana, de las ventas de Byte. El mes en curso no entra en el promedio.</p>
    </div>
  );
}
