"use client";

/**
 * «Usado en» (pedido de Jahnn, 29-dic-2026): en qué recetas entra cada sub-receta. Se calcula solo desde los
 * ingredientes de todas las recetas (lib/recetario.ts), igual que en el Word y la vista previa; no se escribe a mano.
 */

import { useEffect, useState } from "react";
import { getUsosDeRecetas, type UsosDeRecetas } from "@/app/actions/recetario";

/** Los usos de todas las recetas; `vuelta` cambia para volver a leer (al guardar una receta). Llega después de la lista. */
export function useUsosDeRecetas(vuelta: unknown): UsosDeRecetas {
  const [usos, setUsos] = useState<UsosDeRecetas>({});
  useEffect(() => {
    if (!vuelta) return; // la lista todavía no carga
    let vivo = true;
    void getUsosDeRecetas().then((u) => { if (vivo) setUsos(u); }).catch(() => {});
    return () => { vivo = false; };
  }, [vuelta]);
  return usos;
}

/** Renglón de la lista: los primeros usos; el resto, al pasar el mouse. */
export function LineaUsos({ uso }: { uso: UsosDeRecetas[string] | undefined }) {
  if (!uso) return null;
  if (uso.en.length === 0) return uso.base ? <div className="text-[11px] text-gray-400">Ninguna receta vigente la usa</div> : null;
  return (
    <div className="text-[11px] text-gray-500" title={uso.en.join(", ")}>
      <span className="font-medium text-primary">Usado en</span> {uso.en.slice(0, 4).join(", ")}{uso.en.length > 4 && ` y ${uso.en.length - 4} más`}
    </div>
  );
}

/** Recuadro de la ficha: todos los usos. */
export function CuadroUsos({ recetaRef }: { recetaRef: string }) {
  const uso = useUsosDeRecetas(recetaRef)[recetaRef];
  if (!uso || (uso.en.length === 0 && !uso.base)) return null;
  return (
    <div className="rounded-xl border border-gray-200/80 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-gray-900">Usado en</span>
        <span className="text-xs text-gray-500">{uso.en.length > 0 ? `${uso.en.length} ${uso.en.length === 1 ? "receta" : "recetas"}` : "ninguna receta vigente"}</span>
      </div>
      {uso.en.length > 0 && <p className="mt-1 text-xs text-gray-700">{uso.en.join(" · ")}</p>}
    </div>
  );
}
