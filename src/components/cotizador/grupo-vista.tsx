"use client";

/** Grupo → Cotizador: los dos cotizadores, separados. Cafeterías (combos para grupos) y Atelier (clientes B2B). */

import { useEffect, useState } from "react";
import { listarCotizacionesB2B } from "@/app/actions/cotizador-b2b";
import { CotizadorVista } from "./cotizador-vista";
import { CotizadorB2B } from "./b2b-vista";

export function CotizadorGrupo({ inicial, abrirId }: { inicial: "cafeterias" | "atelier"; abrirId: string | null }) {
  const [cual, setCual] = useState<"cafeterias" | "atelier">(inicial);
  // Solo la primera vez: al cambiar de pestaña no se vuelve a abrir.
  const [abrir, setAbrir] = useState(abrirId);
  // Lo que Luis pide aprobar vive en la otra pestaña: sin este número no se vería al entrar.
  const [pendientes, setPendientes] = useState(0);
  useEffect(() => {
    let vivo = true;
    void listarCotizacionesB2B().then((r) => { if (vivo && r.ok) setPendientes(r.filas.filter((f) => f.estado === "por_aprobar").length); }).catch(() => {});
    return () => { vivo = false; };
  }, [cual]);
  return (
    <div className="space-y-4">
      <div className="mx-auto grid max-w-4xl grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1" role="group" aria-label="Qué cotizador">
        {([["cafeterias", "Cafeterías", "Fonavi y Centro"], ["atelier", "Atelier", "Clientes B2B"]] as const).map(([k, t, d]) => (
          <button key={k} type="button" aria-pressed={cual === k} onClick={() => { setCual(k); setAbrir(null); }} className={`rounded-lg px-3 py-2 text-center ${cual === k ? "bg-white shadow-sm" : "hover:bg-gray-50"}`}>
            <span className={`text-sm font-semibold ${cual === k ? "text-primary" : "text-gray-700"}`}>{t}</span>
            {k === "atelier" && cual !== "atelier" && pendientes > 0 && <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{pendientes} por aprobar</span>}
            <span className="block text-xs text-gray-500">{d}</span>
          </button>
        ))}
      </div>
      {cual === "cafeterias" ? <CotizadorVista sede={null} abrirId={abrir} /> : <CotizadorB2B abrirId={abrir} />}
    </div>
  );
}
