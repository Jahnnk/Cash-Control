"use client";

/** Eliminar una cotización, con confirmación en el mismo lugar. Igual en los dos cotizadores. */

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { avisarResuelta } from "./usar-por-aprobar";
import { SECUNDARIO } from "./piezas";

export function Eliminar({ numero, cliente, accion, onListo }: {
  numero: string; cliente: string; accion: () => Promise<{ ok: true } | { ok: false; error: string }>; onListo: () => void;
}) {
  const { showToast } = useToast();
  const [paso, setPaso] = useState<"cerrado" | "confirmar" | "borrando">("cerrado");
  async function borrar() {
    setPaso("borrando");
    const r = await accion().catch(() => ({ ok: false as const, error: "No se pudo. Revisa tu internet y reintenta." }));
    if (!r.ok) { setPaso("cerrado"); showToast(r.error, "error"); return; }
    avisarResuelta();
    showToast("Cotización eliminada");
    onListo();
  }
  if (paso === "cerrado") {
    return <button type="button" onClick={() => setPaso("confirmar")} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-red-700 hover:underline"><Trash2 className="h-4 w-4" />Eliminar cotización</button>;
  }
  return (
    <div role="group" aria-label="Confirmar eliminación" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
      <p className="text-sm text-red-900">¿Eliminar <b>{numero}</b> de <b>{cliente}</b>? Saldrá de la lista.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={paso === "borrando"} onClick={() => void borrar()} className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">{paso === "borrando" && <Loader2 className="h-4 w-4 animate-spin" />}Sí, eliminar</button>
        <button type="button" disabled={paso === "borrando"} onClick={() => setPaso("cerrado")} className={SECUNDARIO}>Cancelar</button>
      </div>
    </div>
  );
}
