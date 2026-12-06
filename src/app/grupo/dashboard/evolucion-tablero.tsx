"use client";

/**
 * Evolución mes a mes de las cinco cifras del tablero (pedido de Jahnn, 6-dic-2026): ventas, margen bruto, EBITDA,
 * utilidad neta y flujo de caja, para el grupo o la sede elegida, en el rango de meses que se escoja. Plegada: cada mes se
 * calcula entero, así que se lee recién al abrirla. Cálculo: lib/tablero.ts (mismas cifras que las fichas de arriba).
 */

import { useCallback, useEffect, useState } from "react";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SeccionDesplegable } from "@/components/productos/ui";
import { getSerieTablero } from "@/app/actions/tablero";
import { MAX_MESES_SERIE, mesesEntre, PRIMER_MES_TABLERO, type PuntoSerie } from "@/lib/tablero";

const CORTO = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const corto = (m: string) => `${CORTO[Number(m.slice(5, 7)) - 1]}${m.slice(2, 4) !== "26" ? ` ${m.slice(2, 4)}` : ""}`;
const largo = (m: string) => `${LARGO[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const soles = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
const miles = (n: number) => `${n < 0 ? "−" : ""}${(Math.abs(n) / 1000).toLocaleString("es-PE", { maximumFractionDigits: Math.abs(n) < 10_000 ? 1 : 0 })} mil`;
const pct = (n: number | null) => (n === null ? "—" : `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("es-PE", { maximumFractionDigits: 1 })}%`);
const mesMenos = (mes: string, n: number) => { const [y, m] = mes.split("-").map(Number); return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7); };

type Clave = "ventas" | "margen" | "ebitda" | "utilidad" | "flujo";
const INDICADORES: { clave: Clave; nombre: string; monto: keyof PuntoSerie; pct: keyof PuntoSerie | null }[] = [
  { clave: "ventas", nombre: "Ventas", monto: "ventas", pct: null },
  { clave: "margen", nombre: "Margen bruto", monto: "margenBruto", pct: "margenPct" },
  { clave: "ebitda", nombre: "EBITDA", monto: "ebitda", pct: "ebitdaPct" },
  { clave: "utilidad", nombre: "Utilidad neta", monto: "utilidad", pct: "utilidadPct" },
  { clave: "flujo", nombre: "Flujo de caja", monto: "flujo", pct: null },
];
const VERDE = "#098B5F", ROJO = "#C0392B", OSCURO = "#004C40";

type Props = {
  /** null = el grupo. */
  sede: number | null;
  nombre: string;
  /** Último mes del rango al abrir (el que mira el tablero). */
  hastaInicial: string;
  ultimoCerrado: string;
  /** Tocar un mes lo lleva al tablero de arriba. */
  onMes: (mes: string) => void;
};

export function EvolucionTablero({ sede, nombre, hastaInicial, ultimoCerrado, onMes }: Props) {
  const [abierta, setAbierta] = useState(false);
  const [hasta, setHasta] = useState(hastaInicial);
  const [desde, setDesde] = useState(() => { const d = mesMenos(hastaInicial, 5); return d < PRIMER_MES_TABLERO ? PRIMER_MES_TABLERO : d; });
  const [serie, setSerie] = useState<{ rango: string; meses: string[]; datos: Record<number, PuntoSerie[]> } | { rango: string; error: string } | null>(null);
  const rango = `${desde}|${hasta}`;

  const leer = useCallback((d: string, h: string) => {
    getSerieTablero(d, h).then((r) => setSerie(r.ok ? { rango: `${d}|${h}`, meses: r.meses, datos: r.serie } : { rango: `${d}|${h}`, error: r.error }));
  }, []);
  useEffect(() => { if (abierta) leer(desde, hasta); }, [abierta, desde, hasta, leer]);

  const meses = mesesEntre(PRIMER_MES_TABLERO, ultimoCerrado);
  const n = mesesEntre(desde, hasta).length;
  const cargando = abierta && serie?.rango !== rango;
  const puntos = serie && "datos" in serie && serie.rango === rango ? serie.datos[sede ?? 0] ?? [] : [];

  return (
    <SeccionDesplegable
      className="mt-4"
      titulo="Evolución mes a mes"
      subtitulo={`Ventas, margen bruto, EBITDA, utilidad neta y flujo de caja ${sede === null ? "del Grupo" : `de ${nombre}`}, en los meses que elijas. Toca un mes para verlo arriba.`}
      onAbrir={() => setAbierta(true)}
    >
      <div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-gray-500"><span className="mb-1 block">Desde</span>
            <select value={desde} onChange={(e) => setDesde(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-900">
              {meses.filter((m) => m <= hasta).map((m) => <option key={m} value={m}>{largo(m)}</option>)}
            </select>
          </label>
          <label className="text-xs text-gray-500"><span className="mb-1 block">Hasta</span>
            <select value={hasta} onChange={(e) => setHasta(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-900">
              {meses.filter((m) => m >= desde).map((m) => <option key={m} value={m}>{largo(m)}</option>)}
            </select>
          </label>
          {n > MAX_MESES_SERIE && <span className="pb-2 text-xs text-amber-700">Elige hasta {MAX_MESES_SERIE} meses.</span>}
        </div>
        {cargando ? <p className="mt-4 text-sm text-gray-500">Calculando {n} {n === 1 ? "mes" : "meses"}…</p>
          : serie && "error" in serie ? <p className="mt-4 text-sm text-gray-500">{serie.error}</p>
          : <CuerpoEvolucion puntos={puntos} onMes={onMes} />}
      </div>
    </SeccionDesplegable>
  );
}

/** Las cinco cifras de una serie: botones para elegir cuál, gráfico y tabla con los números exactos. */
export function CuerpoEvolucion({ puntos, onMes }: { puntos: PuntoSerie[]; onMes: (mes: string) => void }) {
  const [clave, setClave] = useState<Clave>("ebitda");
  const ind = INDICADORES.find((i) => i.clave === clave)!;
  const data = puntos.map((p) => ({ mes: p.mes, etiqueta: corto(p.mes), monto: p[ind.monto] as number | null, pct: ind.pct ? (p[ind.pct] as number | null) : null, provisional: p.provisional }));
  const conDato = data.filter((d) => d.monto !== null);
  const primero = conDato[0], ultimo = conDato.at(-1);
  const cambio = primero && ultimo && primero !== ultimo ? (ultimo.monto as number) - (primero.monto as number) : null;

  return (
    <>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Qué cifra ver">
          {INDICADORES.map((i) => (
            <button key={i.clave} type="button" onClick={() => setClave(i.clave)} aria-pressed={clave === i.clave}
              className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${clave === i.clave ? "bg-primary text-white ring-primary" : "bg-white text-gray-700 ring-gray-200 hover:ring-gray-400"}`}>
              {i.nombre}
            </button>
          ))}
        </div>

              {cambio !== null && primero && ultimo && (
                <p className="mt-3 text-sm text-gray-600">
                  {ind.nombre}: de <b className="tabular-nums text-gray-900">{soles(primero.monto as number)}</b> en {largo(primero.mes)} a{" "}
                  <b className="tabular-nums text-gray-900">{soles(ultimo.monto as number)}</b> en {largo(ultimo.mes)}{" "}
                  (<span className={cambio >= 0 ? "text-emerald-700" : "text-red-700"}>{cambio >= 0 ? "+" : ""}{soles(cambio)}</span>).
                </p>
              )}
              <div className="mt-3 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data} margin={{ top: 8, right: ind.pct ? 8 : 0, left: 0, bottom: 0 }}
                    onClick={(e) => { const m = (e as { activePayload?: { payload: { mes: string } }[] } | null)?.activePayload?.[0]?.payload.mes; if (m) onMes(m); }}>
                    <CartesianGrid vertical={false} stroke="#EEF0EF" />
                    <XAxis dataKey="etiqueta" tick={{ fontSize: 12, fill: "#6B7280" }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="s" tickFormatter={miles} tick={{ fontSize: 11, fill: "#9CA3AF" }} axisLine={false} tickLine={false} width={56} />
                    {ind.pct && <YAxis yAxisId="p" orientation="right" tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 11, fill: "#9CA3AF" }} axisLine={false} tickLine={false} width={40} />}
                    <ReferenceLine yAxisId="s" y={0} stroke="#D1D5DB" />
                    <Tooltip
                      cursor={{ fill: "rgba(0,0,0,0.04)" }}
                      formatter={(v, nombreSerie) => (nombreSerie === "pct" ? [pct(v as number), "% de la venta"] : [soles(v as number), ind.nombre])}
                      labelFormatter={(_, p) => { const x = p?.[0]?.payload as { mes: string; provisional: boolean } | undefined; return x ? `${largo(x.mes)}${x.provisional ? " · provisional" : ""}` : ""; }}
                    />
                    <Bar yAxisId="s" dataKey="monto" radius={[4, 4, 0, 0]} maxBarSize={44} cursor="pointer">
                      {data.map((d) => <Cell key={d.mes} fill={d.monto !== null && d.monto < 0 ? ROJO : VERDE} fillOpacity={d.provisional ? 0.5 : 1} />)}
                    </Bar>
                    {ind.pct && <Line yAxisId="p" dataKey="pct" type="monotone" stroke={OSCURO} strokeWidth={2} dot={{ r: 3 }} connectNulls />}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1 text-[11px] text-gray-400">
                Barras: soles{ind.pct ? " · línea: % de la venta (escala derecha)" : ""}. Rojo = negativo. Barra clara = mes con el Excel incompleto.
              </p>

              {/* Las cinco cifras juntas, para leer los números exactos. */}
              <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Cifra</th>
                      {puntos.map((p) => (
                        <th key={p.mes} className="px-3 py-2 text-right font-medium">
                          <button type="button" onClick={() => onMes(p.mes)} className="hover:text-primary hover:underline">{corto(p.mes)}</button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {INDICADORES.map((i) => (
                      <tr key={i.clave} className={`border-t border-gray-100 ${i.clave === clave ? "bg-emerald-50/50" : ""}`}>
                        <td className="whitespace-nowrap px-3 py-2 text-left text-gray-700">{i.nombre}</td>
                        {puntos.map((p) => {
                          const v = p[i.monto] as number | null, q = i.pct ? (p[i.pct] as number | null) : null;
                          return (
                            <td key={p.mes} className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${v !== null && v < 0 ? "text-red-700" : "text-gray-900"}`}>
                              {v === null ? "—" : `${v < 0 ? "−" : ""}${Math.round(Math.abs(v)).toLocaleString("es-PE")}`}
                              {q !== null && <span className="block text-[10px] text-gray-400">{pct(q)}</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
    </>
  );
}
