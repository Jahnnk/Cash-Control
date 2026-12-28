"use client";

/**
 * Cotizador de grupos (27-dic-2026). La misma pantalla en Grupo (las dos sedes) y en Fonavi y Centro (solo la suya). Lo
 * que cada persona puede ver o hacer lo decide el servidor (actions/cotizador.ts).
 */

import { useCallback, useEffect, useState } from "react";
import { Calculator, ChevronRight, Plus, Settings2 } from "lucide-react";
import { getCotizacion, listarCotizador, type FilaLista } from "@/app/actions/cotizador";
import type { VistaCotizacion } from "@/lib/cotizador/vista";
import { NOMBRE_ESTADO, type Estado } from "@/lib/cotizador/reglas";
import { fechaCorta, soles } from "@/lib/cotizador/mensaje";
import { useToast } from "@/components/toast-provider";
import { PastillaEstado, PRINCIPAL, SECUNDARIO, Tarjeta } from "./piezas";
import { FormularioCotizacion } from "./formulario";
import { DetalleCotizacion } from "./detalle";
import { ConfiguracionCotizador } from "./configuracion";

type Pantalla = { que: "lista" } | { que: "config" } | { que: "form"; origen: VistaCotizacion | null; duplicar: boolean } | { que: "detalle"; c: VistaCotizacion };

export function CotizadorVista({ sede }: { sede: "fonavi" | "centro" | null }) {
  const { showToast } = useToast();
  const [pantalla, setPantalla] = useState<Pantalla>({ que: "lista" });
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof listarCotizador>> | null>(null);
  const [filtro, setFiltro] = useState<Estado | "todas">("todas");
  const [abriendo, setAbriendo] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setDatos(await listarCotizador(sede).catch(() => ({ ok: false as const, error: "No pude leer las cotizaciones. Revisa tu internet." })));
  }, [sede]);
  useEffect(() => {
    let vivo = true;
    void listarCotizador(sede).catch(() => ({ ok: false as const, error: "No pude leer las cotizaciones. Revisa tu internet." })).then((d) => { if (vivo) setDatos(d); });
    return () => { vivo = false; };
  }, [sede]);

  const ir = (p: Pantalla) => { setPantalla(p); window.scrollTo({ top: 0 }); };
  const volver = () => { ir({ que: "lista" }); void cargar(); };
  async function abrir(f: FilaLista) {
    setAbriendo(f.id);
    const r = await getCotizacion(f.id).catch(() => ({ ok: false as const, error: "No pude abrirla. Revisa tu internet." }));
    setAbriendo(null);
    if (r.ok) ir({ que: "detalle", c: r.cotizacion }); else showToast(r.error, "error");
  }

  if (pantalla.que === "form") {
    return <FormularioCotizacion sede={sede} origen={pantalla.origen} duplicar={pantalla.duplicar} onListo={(c) => ir({ que: "detalle", c })} onVolver={volver} />;
  }
  if (pantalla.que === "detalle") {
    const c = pantalla.c;
    return <DetalleCotizacion key={`${c.id}-${c.version}`} cotizacion={c} decide={datos?.ok ? datos.decide : false} onCambio={(n) => setPantalla({ que: "detalle", c: n })}
      onEditar={() => ir({ que: "form", origen: c, duplicar: false })} onDuplicar={() => ir({ que: "form", origen: c, duplicar: true })} onVolver={volver} />;
  }
  if (pantalla.que === "config") return <ConfiguracionCotizador onVolver={volver} />;

  const filas = datos?.ok ? datos.filas : [];
  const cuenta = (e: Estado) => filas.filter((f) => f.estado === e).length;
  const estados = (Object.keys(NOMBRE_ESTADO) as Estado[]).filter((e) => cuenta(e) > 0);
  const vistas = filtro === "todas" ? filas : filas.filter((f) => f.estado === filtro);
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-gray-900"><Calculator className="h-5 w-5 text-primary" />Cotizador de grupos</h1>
          <p className="mt-1 text-xs text-gray-500">Arma el combo, obtén el precio por persona y envía la cotización.</p>
        </div>
        {datos?.ok && (
          <div className="flex w-full gap-2 sm:w-auto">
            <button type="button" onClick={() => ir({ que: "form", origen: null, duplicar: false })} className={`${PRINCIPAL} flex-1`}><Plus className="h-4 w-4" />Nueva cotización</button>
            {datos.decide && <button type="button" onClick={() => ir({ que: "config" })} className={SECUNDARIO} aria-label="Configuración del cotizador"><Settings2 className="h-4 w-4" /></button>}
          </div>
        )}
      </div>

      {!datos && <Tarjeta><p className="py-6 text-center text-sm text-gray-500">Cargando…</p></Tarjeta>}
      {datos && !datos.ok && <Tarjeta><p className="py-6 text-center text-sm text-gray-600">{datos.error}</p></Tarjeta>}
      {datos?.ok && filas.length === 0 && <Tarjeta><p className="py-6 text-center text-sm text-gray-500">Todavía no hay cotizaciones.</p></Tarjeta>}
      {filas.length > 0 && (
        <>
          {estados.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por estado">
              {(["todas", ...estados] as const).map((e) => (
                <button key={e} type="button" aria-pressed={filtro === e} onClick={() => setFiltro(e)} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${filtro === e ? "border-primary bg-primary text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"}`}>
                  {e === "todas" ? `Todas (${filas.length})` : `${NOMBRE_ESTADO[e]} (${cuenta(e)})`}
                </button>
              ))}
            </div>
          )}
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
            {vistas.map((f) => (
              <li key={f.id}>
                <button type="button" disabled={!!abriendo} onClick={() => void abrir(f)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 ${abriendo === f.id ? "opacity-50" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="truncate text-sm font-semibold text-gray-900">{f.cliente}</span><PastillaEstado estado={f.estado} /></div>
                    <div className="mt-0.5 text-xs text-gray-500">{f.numero}{sede ? "" : ` · ${f.sede}`} · {fechaCorta(f.fechaEvento)} · {f.personas} personas{f.noAprobada ? " · precio no aprobado" : ""}</div>
                  </div>
                  <div className="shrink-0 text-right"><div className="text-sm font-bold tabular-nums text-gray-900">{soles(f.total)}</div><div className="text-xs tabular-nums text-gray-500">{soles(f.precio)} c/u</div></div>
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
