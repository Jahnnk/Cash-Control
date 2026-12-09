"use client";

import { useState } from "react";
import Link from "next/link";
import { SeccionDesplegable } from "@/components/productos/ui";
import { formatCurrency, monthLabel } from "@/lib/utils";
import {
  getPlanMetasVentas, guardarMetasVentasPlan, type PlanMetasVentas, type CambioMetaPlan,
} from "@/app/actions/metas-ventas-plan";

/**
 * «Metas de ventas por mes» (29-nov-2026): dirección planifica la meta de
 * ventas del bono de cada sede, mes a mes (hay meses altos y meses bajos).
 * Mes con meta escrita → manda esa. Mes vacío → la meta automática
 * (promedio de los 3 últimos meses cerrados).
 * Desde el 6-dic-2026 es también la meta de empresa (incluye Atelier, sin bono). La única puerta para
 * escribirla es Sistema de Dirección → Metas; en Bonos e Incentivos se ve con `soloLectura`.
 */

function anioActual(): number {
  return Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 4));
}

const clave = (id: number, month: string) => `${id}|${month}`;
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function aNumero(texto: string): number | null | "error" {
  const limpio = texto.replace(/[S/\s,]/g, "").trim();
  if (limpio === "") return null;
  const n = Number(limpio);
  return Number.isFinite(n) && n > 0 ? n : "error";
}

export function MetasVentasPlan({ soloLectura = false, onGuardado }: {
  /** Solo mirar (Bonos e Incentivos): se escribe en Sistema de Dirección → Metas. */
  soloLectura?: boolean;
  /** Tras guardar, para que la pantalla que la contiene vuelva a leer el avance. */
  onGuardado?: () => void;
} = {}) {
  const [year, setYear] = useState(anioActual);
  const [data, setData] = useState<PlanMetasVentas | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [borrador, setBorrador] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  async function cargar(y: number) {
    setCargando(true);
    setError(null);
    setAviso(null);
    const r = await getPlanMetasVentas(y);
    setCargando(false);
    if (!r.ok) { setError(r.error); return; }
    setData(r.data);
    setBorrador({});
  }

  function cambiarAnio(y: number) {
    setYear(y);
    void cargar(y);
  }

  const cambios: CambioMetaPlan[] = [];
  let hayError = false;
  if (data) {
    for (const m of data.meses) {
      for (const s of data.sedes) {
        const k = clave(s.businessId, m.month);
        if (!(k in borrador)) continue;
        const v = aNumero(borrador[k]);
        if (v === "error") { hayError = true; continue; }
        if (v !== m.celdas[s.businessId].plan) cambios.push({ businessId: s.businessId, month: m.month, meta: v });
      }
    }
  }

  async function guardar() {
    if (cambios.length === 0 || hayError) return;
    setGuardando(true);
    setAviso(null);
    const r = await guardarMetasVentasPlan(cambios);
    setGuardando(false);
    if (!r.ok) { setAviso(r.error); return; }
    setAviso(`Listo: ${r.guardadas} meta(s) guardada(s).`
      + (r.presupuestosSincronizados > 0 ? ` El presupuesto en borrador de ${r.presupuestosSincronizados} mes(es) ya usa la nueva meta.` : "")
      + (r.presupuestosAprobados.length > 0 ? ` Ojo: el presupuesto ya aprobado de ${r.presupuestosAprobados.join(", ")} sigue con la venta anterior; vuelve a aprobarlo en «Gastos del mes».` : ""));
    await cargar(year);
    onGuardado?.();
  }

  const editable = !!data?.puedeEditar && !soloLectura;
  const planificadas = data
    ? data.meses.reduce((t, m) => t + data.sedes.filter((s) => m.celdas[s.businessId].plan !== null).length, 0)
    : null;

  return (
    <SeccionDesplegable
      titulo="🎯 Metas de ventas por mes"
      subtitulo="La meta de ventas de cada sede, mes a mes. Manda en el bono, el Dashboard y Metas. En Fonavi y Centro, mes vacío = meta automática del bono (promedio de los 3 últimos meses)."
      resumen={
        <span className="text-xs text-gray-500">
          {soloLectura
            ? "Se escriben en Sistema de Dirección → Metas."
            : planificadas === null ? "Solo dirección escribe las metas." : `${year}: ${planificadas} meta(s) planificada(s).`}
        </span>
      }
      onAbrir={() => { if (!data && !cargando) void cargar(year); }}
    >
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {[anioActual(), anioActual() + 1].map((y) => (
          <button
            key={y}
            onClick={() => cambiarAnio(y)}
            className={`px-3 py-1.5 text-xs rounded-lg border ${y === year ? "bg-primary text-white border-primary" : "border-gray-300 text-gray-700 hover:bg-gray-50"}`}
          >
            {y}
          </button>
        ))}
      </div>

      {cargando && <div className="text-sm text-gray-500 py-6 text-center">Cargando metas…</div>}
      {error && <div className="text-sm text-red-600 py-3">{error}</div>}

      {data && !cargando && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.meses.map((m) => {
              const pasado = m.month < data.mesActual;
              const enCurso = m.month === data.mesActual;
              return (
                <div
                  key={m.month}
                  className={`rounded-xl border p-3 ${enCurso ? "border-primary/50 bg-primary/5" : "border-gray-200"} ${pasado ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-gray-900">{mayuscula(monthLabel(m.month))}</span>
                    {enCurso && <span className="text-[10px] uppercase text-primary font-semibold">En curso</span>}
                    {pasado && <span className="text-[10px] uppercase text-gray-400">Terminado</span>}
                  </div>
                  <div className="space-y-2">
                    {data.sedes.map((s) => {
                      const c = m.celdas[s.businessId];
                      const k = clave(s.businessId, m.month);
                      const valor = k in borrador ? borrador[k] : c.plan !== null ? String(c.plan) : "";
                      const invalido = k in borrador && aNumero(borrador[k]) === "error";
                      const auto = c.congelada ?? c.automatica;
                      return (
                        <div key={s.businessId}>
                          <label className="flex items-center gap-2">
                            <span className="text-xs text-gray-600 w-14 shrink-0">{s.sede}</span>
                            <span className="text-xs text-gray-400">S/</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={valor}
                              disabled={!editable || pasado}
                              placeholder={s.bono ? "Automática" : "Sin meta"}
                              onChange={(e) => setBorrador((b) => ({ ...b, [k]: e.target.value }))}
                              className={`w-full min-w-0 text-sm px-2 py-1 rounded-md border ${invalido ? "border-red-400" : "border-gray-300"} disabled:bg-gray-50 disabled:text-gray-500`}
                            />
                          </label>
                          <p className="text-[10px] text-gray-400 ml-16 mt-0.5">
                            {c.plan !== null
                              ? s.bono ? "Planificada" : "Planificada · sin bono"
                              : !s.bono
                                ? "Sin bono: si no hay meta, usa el presupuesto aprobado"
                                : auto !== null
                                ? c.congelada !== null
                                  ? `Automática: ${formatCurrency(auto)} (congelada)`
                                  : `Automática hoy: ${formatCurrency(auto)} (se congela el primer lunes)`
                                : pasado
                                  ? "Sin meta"
                                  : "Automática (se calcula al llegar el mes)"}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 text-[11px] text-gray-500 space-y-1">
            <p>Si cambias la meta del mes en curso, el equipo ve la meta nueva al instante. Los meses terminados no se cambian.</p>
            <p>Para volver a la meta automática, borra el monto y guarda.</p>
          </div>

          {soloLectura ? (
            <p className="mt-3 text-xs text-gray-500">
              Para cambiarlas, ve a <Link href="/grupo/direccion?vista=metas" className="text-primary underline">Sistema de Dirección → Metas</Link>.
            </p>
          ) : editable ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                onClick={() => void guardar()}
                disabled={guardando || cambios.length === 0 || hayError}
                className="px-4 py-2 text-xs font-medium text-white bg-primary hover:bg-primary-light rounded-lg disabled:opacity-50"
              >
                {guardando ? "Guardando…" : `Guardar cambios${cambios.length > 0 ? ` (${cambios.length})` : ""}`}
              </button>
              {hayError && <span className="text-xs text-red-600">Revisa los montos marcados en rojo.</span>}
              {aviso && <span className="text-xs text-gray-700">{aviso}</span>}
            </div>
          ) : (
            <p className="mt-3 text-xs text-gray-500">Solo dirección puede cambiar las metas.</p>
          )}
        </>
      )}
    </SeccionDesplegable>
  );
}
