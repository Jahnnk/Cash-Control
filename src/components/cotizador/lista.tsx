"use client";

/** La lista de cotizaciones con su filtro por estado: la usan el cotizador de grupos y el B2B de Atelier. */

import { useState } from "react";
import { Calculator, ChevronRight, Plus, Settings2 } from "lucide-react";
import { NOMBRE_ESTADO, type Estado } from "@/lib/cotizador/reglas";
import { PastillaEstado, PRINCIPAL, SECUNDARIO, Tarjeta } from "./piezas";

export type FilaVisible = { id: string; cliente: string; estado: Estado; linea: string; monto: string; submonto: string;
  /** Lleva el beneficio de colaborador: se puede filtrar para ver a quién se le dio y cuántas veces. */
  colaborador?: boolean };

export function ListaCotizaciones({ titulo, ayuda, filas, error, abriendo, onAbrir, onNueva, onConfig }: {
  titulo: string; ayuda: string;
  /** null = todavía cargando. */
  filas: FilaVisible[] | null;
  error: string | null; abriendo: string | null;
  onAbrir: (id: string) => void; onNueva: () => void;
  /** Solo Jahnn. */
  onConfig?: () => void;
}) {
  const [filtro, setFiltro] = useState<Estado | "todas" | "colaboradores">("todas");
  const todas = filas ?? [];
  const cuenta = (e: Estado) => todas.filter((f) => f.estado === e).length;
  const estados = (Object.keys(NOMBRE_ESTADO) as Estado[]).filter((e) => cuenta(e) > 0);
  const deColaborador = todas.filter((f) => f.colaborador);
  const vistas = filtro === "todas" ? todas : filtro === "colaboradores" ? deColaborador : todas.filter((f) => f.estado === filtro);
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-gray-900"><Calculator className="h-5 w-5 text-primary" />{titulo}</h1>
          <p className="mt-1 text-xs text-gray-500">{ayuda}</p>
        </div>
        {filas && !error && (
          <div className="flex w-full gap-2 sm:w-auto">
            <button type="button" onClick={onNueva} className={`${PRINCIPAL} flex-1`}><Plus className="h-4 w-4" />Nueva cotización</button>
            {onConfig && <button type="button" onClick={onConfig} className={SECUNDARIO} aria-label="Configuración del cotizador"><Settings2 className="h-4 w-4" /></button>}
          </div>
        )}
      </div>

      {error ? <Tarjeta><p className="py-6 text-center text-sm text-gray-600">{error}</p></Tarjeta>
        : !filas ? <Tarjeta><p className="py-6 text-center text-sm text-gray-500">Cargando…</p></Tarjeta>
        : todas.length === 0 && <Tarjeta><p className="py-6 text-center text-sm text-gray-500">Todavía no hay cotizaciones.</p></Tarjeta>}
      {!error && todas.length > 0 && (
        <>
          {(estados.length > 1 || deColaborador.length > 0) && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por estado">
              {(["todas", ...estados, ...(deColaborador.length > 0 ? ["colaboradores" as const] : [])] as const).map((e) => (
                <button key={e} type="button" aria-pressed={filtro === e} onClick={() => setFiltro(e)} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${filtro === e ? "border-primary bg-primary text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"}`}>
                  {e === "todas" ? `Todas (${todas.length})` : e === "colaboradores" ? `Colaboradores (${deColaborador.length})` : `${NOMBRE_ESTADO[e]} (${cuenta(e)})`}
                </button>
              ))}
            </div>
          )}
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
            {vistas.map((f) => (
              <li key={f.id}>
                <button type="button" disabled={!!abriendo} onClick={() => onAbrir(f.id)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 ${abriendo === f.id ? "opacity-50" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="truncate text-sm font-semibold text-gray-900">{f.cliente}</span><PastillaEstado estado={f.estado} /></div>
                    <div className="mt-0.5 text-xs text-gray-500">{f.linea}</div>
                  </div>
                  <div className="shrink-0 text-right"><div className="text-sm font-bold tabular-nums text-gray-900">{f.monto}</div><div className="text-xs tabular-nums text-gray-500">{f.submonto}</div></div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
