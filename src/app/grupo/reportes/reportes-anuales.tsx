"use client";

/**
 * «Reportes anuales» (dic-2026): un solo Excel con ventas, gastos, resultado, compras, costos, metas, caja y deudas para la
 * reunión anual de socios. Plegado. Al abrirlo dice qué reportes salen completos con los filtros; no repite cifras que ya
 * están en las otras secciones. La descarga y los permisos se resuelven en el servidor (/api/reportes-anuales).
 */

import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { SeccionDesplegable } from "@/components/productos/ui";
import { getEstadoReportesAnuales } from "@/app/actions/reportes-anuales";
import type { Estado, EstadoReporte } from "@/lib/reportes-anuales/tipos";

const COLOR: Record<Estado, string> = {
  Completo: "bg-emerald-50 text-emerald-800", Incompleto: "bg-amber-50 text-amber-800", "Sin datos": "bg-gray-100 text-gray-600", "Sin permiso": "bg-gray-100 text-gray-600",
};
const CAMPO = "mt-1 block w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900";
// Cortos: en el celular los dos meses van en la misma línea.
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Set", "Oct", "Nov", "Dic"];
type Filtros = { sede: string; desde: string; hasta: string };
const INICIAL: Filtros = { sede: "todas", desde: "2026-01", hasta: "2026-12" };

export function ReportesAnuales({ mesActual }: { mesActual: string }) {
  const [filtros, setFiltros] = useState(INICIAL);
  const [estados, setEstados] = useState<EstadoReporte[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [bajando, setBajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Si se cambia un filtro mientras carga, solo vale la última respuesta.
  const pedido = useRef(0);

  // De enero de 2026 a diciembre del año en curso (o de 2026, si aún no termina).
  const anios = Array.from({ length: Number(mesActual.slice(0, 4)) - 2025 }, (_, i) => 2026 + i);
  const opciones = anios.flatMap((a) => MESES.map((m, i) => ({ valor: `${a}-${String(i + 1).padStart(2, "0")}`, texto: `${m} ${a}` })));

  async function cargar(f: Filtros) {
    const n = ++pedido.current;
    setCargando(true); setError(null);
    try {
      const r = await getEstadoReportesAnuales(f);
      if (n !== pedido.current) return;
      if (r.ok) setEstados(r.estados); else { setEstados(null); setError(r.error); }
    } catch {
      if (n === pedido.current) { setEstados(null); setError("No se pudo revisar qué datos hay. Intenta de nuevo."); }
    } finally {
      if (n === pedido.current) setCargando(false);
    }
  }
  const cambiar = (c: Partial<Filtros>) => { const f = { ...filtros, ...c }; setFiltros(f); void cargar(f); };

  async function descargar() {
    setBajando(true); setError(null);
    try {
      const r = await fetch(`/api/reportes-anuales?${new URLSearchParams(filtros)}`, { cache: "no-store" });
      if (!r.ok || !r.headers.get("Content-Type")?.includes("spreadsheetml")) {
        const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
        throw new Error(cuerpo?.error ?? "No se pudo armar el Excel. Intenta de nuevo.");
      }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "CashControl_Reportes.xlsx";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "No hay conexión. Intenta de nuevo.");
    } finally {
      setBajando(false);
    }
  }

  return (
    <SeccionDesplegable
      titulo="Reportes anuales"
      subtitulo="Un solo Excel con todo el año, para la reunión de socios."
      resumen={<span className="text-xs text-gray-500">Ventas, gastos, resultado, compras, costos, planilla, metas, caja y deudas.</span>}
      onAbrir={() => { if (!estados) void cargar(filtros); }}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <label className="col-span-2 min-w-0 text-xs font-medium text-gray-600 sm:col-span-1">Sede
          <select className={CAMPO} value={filtros.sede} onChange={(e) => cambiar({ sede: e.target.value })}>
            <option value="todas">Todas las sedes</option><option value="1">Atelier</option><option value="2">Fonavi</option><option value="3">Centro</option>
          </select>
        </label>
        <label className="min-w-0 text-xs font-medium text-gray-600">Mes inicial
          <select className={CAMPO} value={filtros.desde} onChange={(e) => cambiar({ desde: e.target.value, ...(e.target.value > filtros.hasta ? { hasta: e.target.value } : {}) })}>
            {opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-xs font-medium text-gray-600">Mes final
          <select className={CAMPO} value={filtros.hasta} onChange={(e) => cambiar({ hasta: e.target.value, ...(e.target.value < filtros.desde ? { desde: e.target.value } : {}) })}>
            {opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
          </select>
        </label>
        <button
          type="button" onClick={descargar} disabled={bajando}
          className="col-span-2 inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-light disabled:opacity-60 sm:col-span-1"
        >
          <Download className="h-4 w-4" />{bajando ? "Armando el Excel…" : "Descargar Excel"}
        </button>
      </div>
      <p className="mt-2 text-xs text-gray-500" aria-live="polite">{bajando ? "Puede tardar hasta un minuto. No cierres esta página." : "Descargar no cambia ningún dato."}</p>
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
      {cargando && !estados && <p className="mt-4 text-sm text-gray-500">Revisando qué datos hay…</p>}
      {estados && (
        <ul className={`mt-4 divide-y divide-gray-100 border-t border-gray-100 ${cargando ? "opacity-50" : ""}`} aria-busy={cargando}>
          {estados.map((e) => (
            <li key={e.clave} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:gap-3">
              <div className="flex items-center justify-between gap-3 sm:w-80 sm:shrink-0">
                <span className="text-sm font-medium text-gray-900">{e.nombre}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${COLOR[e.estado]}`}>{e.estado}</span>
              </div>
              {e.motivo && <p className="min-w-0 break-words text-xs leading-relaxed text-gray-500">{e.motivo}</p>}
            </li>
          ))}
        </ul>
      )}
    </SeccionDesplegable>
  );
}
