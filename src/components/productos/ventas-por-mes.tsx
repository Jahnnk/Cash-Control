"use client";

/**
 * Ventas de un producto mes a mes (ficha única, pedido de Jahnn 10-dic-2026): el último mes, 3 o 6 meses cerrados,
 * por sede, en unidades por semana (así un mes a medias se compara con uno entero). Compara el promedio con el de
 * los meses de antes del mismo largo. Arriba, la gráfica de toda la historia con el periodo elegido sombreado. Datos: getMenuDeProducto → historial (la misma serie que usa la matriz).
 */

import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
/** Colores fijos por serie: las dos juntas en el verde de la marca; cada sede, el suyo. */
const COLOR_SERIE: Record<string, string> = { Juntas: "#004C40", Fonavi: "#098B5F", Centro: "#C98A1B" };
const corto = (m: string) => nombreMes(m).replace(/ \d{4}$/, "");

/** Unidades del mes (como en el reporte de Byte), solo en meses cerrados. */
const unidadesMes = (h: Historial[number], sede: "0" | "2" | "3") => {
  const xs = h.sedes.filter((s) => sede === "0" || String(s.businessId) === sede);
  return h.completo && xs.every((s) => s.unidades != null) ? xs.reduce((t, s) => t + (s.unidades ?? 0), 0) : null;
};
/** Venta del mes en soles (reporte de Byte), solo en meses cerrados. */
const ventaMes = (h: Historial[number], sede: "0" | "2" | "3") => {
  const xs = h.sedes.filter((s) => sede === "0" || String(s.businessId) === sede);
  return h.completo && xs.length > 0 && xs.every((s) => s.venta != null) ? xs.reduce((t, s) => t + (s.venta ?? 0), 0) : null;
};
const soles = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
  // Con una sola sede que lo vende, «Juntas» ya es esa sede: no se repite la columna ni la línea.
  const columnas = sede === "0" && (historial[0]?.sedes.length ?? 0) > 1 ? historial[0].sedes : [];

  // Toda la historia (desde abril) en orden; el periodo elegido va sombreado. El mes en curso, con *.
  const nombres = columnas.map((x) => x.sede);
  const serie = historial.map((h) => ({
    etiqueta: `${corto(h.mes)}${h.completo ? "" : "*"}`,
    total: Math.round(delMes(h, sede) * 10) / 10,
    ...Object.fromEntries(h.sedes.map((x) => [x.sede, x.porSemana])),
  }));
  const etiquetaDe = (m: string) => serie[historial.findIndex((h) => h.mes === m)]?.etiqueta;
  const nombreTotal = sede === "0" ? "Juntas" : historial[0]?.sedes.find((x) => String(x.businessId) === sede)?.sede ?? "Por semana";

  return (
    <div className="space-y-2 rounded-lg bg-gray-50 p-2.5">
      {serie.length > 1 && (
        <div className="h-48 w-full" aria-label="Evolución de las ventas por semana">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={serie} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="relleno-ventas-producto" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COLOR_SERIE[nombreTotal] ?? "#004C40"} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={COLOR_SERIE[nombreTotal] ?? "#004C40"} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#E5E7EB" />
              {elegidos.length > 0 && (
                <ReferenceArea x1={etiquetaDe(elegidos[0].mes)} x2={etiquetaDe(elegidos[elegidos.length - 1].mes)} fill="#098B5F" fillOpacity={0.07} />
              )}
              <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6B7280" }} />
              <YAxis tickLine={false} axisLine={false} allowDecimals={false} tick={{ fontSize: 11, fill: "#6B7280" }} />
              <Tooltip formatter={(v, nombre) => [`${un(Number(v))} por semana`, String(nombre)]}
                contentStyle={{ borderRadius: 12, border: "1px solid #E5E7EB", fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,.06)" }} />
              <Area type="monotone" dataKey="total" name={nombreTotal} stroke={COLOR_SERIE[nombreTotal] ?? "#004C40"} strokeWidth={2.5}
                fill="url(#relleno-ventas-producto)" dot={{ r: 3, fill: "#fff", strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
              {nombres.map((nm) => (
                <Line key={nm} type="monotone" dataKey={nm} name={nm} stroke={COLOR_SERIE[nm] ?? "#6B7280"} strokeWidth={1.5}
                  dot={{ r: 2.5 }} activeDot={{ r: 4 }} isAnimationActive={false} />
              ))}
              {nombres.length > 0 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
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
            <th className="py-1 pl-2 text-left font-medium">{sede === "0" && columnas.length > 0 ? "Juntas · por semana" : "Por semana"}</th>
            <th className="py-1 pl-2 text-right font-medium" title="Unidades vendidas en el mes, como en el reporte de Byte">En el mes</th>
            <th className="py-1 pl-2 text-right font-medium" title="Venta del mes en soles, como en el reporte de Byte">Venta del mes</th>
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
                <td className="py-1 pl-2 text-right tabular-nums text-gray-700">{unidadesMes(h, sede)?.toLocaleString("es-PE") ?? "—"}</td>
                <td className="py-1 pl-2 text-right tabular-nums text-gray-700">{(() => { const v = ventaMes(h, sede); return v != null ? soles(v) : "—"; })()}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-[11px] text-gray-500">Por semana = unidades del mes ÷ días del mes × 7, para comparar meses de distinto largo. «En el mes» y «Venta del mes» = lo que dice el reporte de Byte. Sombreado = el periodo elegido. * = el mes en curso: va a medias y no entra en el promedio.</p>
    </div>
  );
}
