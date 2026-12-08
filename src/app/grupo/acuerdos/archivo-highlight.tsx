"use client";

/**
 * Highlight (archivo) — 8-dic-2026. El Highlight se archivó el 20-nov-2026 y ya no tiene pestaña propia:
 * su historial queda aquí, plegado y solo para mirar. Nada se borró. Para «lo más importante de la
 * semana» hoy se usa la prioridad Alta de Acuerdos y tareas.
 */

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { getArchivoHighlight, type ArchivoHighlight } from "@/app/actions/highlight";
import { etiquetaEstado, etiquetaSemana, esSemanal } from "@/lib/highlight";
import { SeccionDesplegable, Pastilla } from "@/components/productos/ui";
import { diaCorto } from "@/components/acuerdos/ui";

const TONO = { logrado: "verde", no_logrado: "rojo", pendiente: "gris" } as const;

export function ArchivoHighlightSeccion({ abiertaAlInicio = false }: { abiertaAlInicio?: boolean }) {
  const [filas, setFilas] = useState<ArchivoHighlight[] | null>(null);
  const cargar = () => { void getArchivoHighlight().then(setFilas); };
  // Llegó por la dirección vieja /grupo/highlight: abierta y con los datos.
  useEffect(() => { if (abiertaAlInicio) void getArchivoHighlight().then(setFilas); }, [abiertaAlInicio]);
  return (
    <SeccionDesplegable
      titulo="Highlight (archivo)"
      subtitulo="La tarea de la semana de cada sede, de agosto a setiembre de 2026. Solo para consultar: hoy lo más importante se marca con prioridad Alta."
      onAbrir={cargar}
      abiertaAlInicio={abiertaAlInicio}
    >
      {filas === null ? (
        <div className="flex justify-center py-6 text-gray-400"><Loader2 className="w-5 h-5 animate-spin" /></div>
      ) : filas.length === 0 ? (
        <p className="text-sm text-gray-500">No hay Highlights guardados.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {filas.map((h) => (
            <li key={h.id} className="py-2.5 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
                <span className="font-medium text-gray-700">{h.sede}</span>
                <span>{esSemanal(h.fecha) ? etiquetaSemana(h.fecha) : diaCorto(h.fecha)}</span>
                {h.asignadoPor && <span>· de {h.asignadoPor}</span>}
                <Pastilla tono={TONO[h.estado] ?? "gris"}>{etiquetaEstado(h.estado)}</Pastilla>
              </div>
              <p className="text-sm text-gray-900">{h.texto}</p>
              {h.tieneReflect && (
                <p className="text-xs text-gray-600 whitespace-pre-line">
                  {[h.reflectAyudo && `Me ayudó: ${h.reflectAyudo}`, h.reflectDistrajo && `Me distrajo: ${h.reflectDistrajo}`, h.reflectManana && `Probaré: ${h.reflectManana}`].filter(Boolean).join("\n")}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </SeccionDesplegable>
  );
}
