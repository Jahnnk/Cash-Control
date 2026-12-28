"use client";

/** Cuántas cotizaciones esperan el visto bueno, para el número del menú. Se relee al volver a la pestaña (máximo cada 3 minutos). */

import { useEffect, useState } from "react";
import { getCotizacionesPorAprobar } from "@/app/actions/cotizador-aprobaciones";

const EVENTO = "cotizaciones:resuelta";
/** Lo llama la pantalla al aprobar o devolver una, para que el número baje en el momento. */
export const avisarResuelta = () => window.dispatchEvent(new Event(EVENTO));

export function usePorAprobar(activo: boolean): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!activo) return;
    let vivo = true, ultima = 0;
    const leer = () => {
      ultima = Date.now();
      void getCotizacionesPorAprobar().then((r) => { if (vivo) setN(r?.length ?? 0); }).catch(() => {});
    };
    const alVolver = () => { if (document.visibilityState === "visible" && Date.now() - ultima > 180_000) leer(); };
    leer();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener(EVENTO, leer);
    return () => { vivo = false; document.removeEventListener("visibilitychange", alVolver); window.removeEventListener(EVENTO, leer); };
  }, [activo]);
  return activo ? n : 0;
}
