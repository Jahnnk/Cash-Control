"use client";

/**
 * Pestaña «Supervisiones» de Acuerdos y tareas (8-dic-2026). Antes era su propia pestaña del menú
 * (Grupo → Supervisiones); Jahnn pidió que viva aquí para no duplicar apartados. Es la MISMA consola
 * con los MISMOS datos (tablas supervision_*): el requisito del bono sigue leyéndolos igual.
 */

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { getConsolaSupervision, type ConsolaSupervision } from "@/app/actions/supervisiones";
import { SupervisionesConsole } from "../supervisiones/supervisiones-console";

export function SupervisionesTab({ hoy }: { hoy: string }) {
  const [data, setData] = useState<ConsolaSupervision | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void getConsolaSupervision(hoy.slice(0, 7)).then((r) => {
      if (!vivo) return;
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => { vivo = false; };
  }, [hoy]);

  if (error) return <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">{error}</div>;
  if (!data) return <div className="flex justify-center py-16 text-gray-400"><Loader2 className="w-6 h-6 animate-spin" /></div>;
  return <SupervisionesConsole inicial={data} hoy={hoy} />;
}
