"use server";

/** Reportes anuales: qué reportes salen completos con estos filtros. Solo lectura y solo dirección. */

import { getSessionRole } from "@/lib/session-access";
import { costosDe } from "@/lib/reportes-anuales/armar";
import { estadosDe } from "@/lib/reportes-anuales/estados";
import { fechaLima, leerFiltro, permisosDe } from "@/lib/reportes-anuales/filtro";
import { leerBase } from "@/lib/reportes-anuales/leer";
import type { EstadoReporte } from "@/lib/reportes-anuales/tipos";

export async function getEstadoReportesAnuales(p: { sede: string; desde: string; hasta: string }): Promise<{ ok: true; estados: EstadoReporte[] } | { ok: false; error: string }> {
  const permisos = permisosDe(await getSessionRole());
  if (!permisos) return { ok: false, error: "Solo dirección." };
  const f = leerFiltro(p);
  if (!f.ok) return f;
  try {
    const base = await leerBase(f.filtro, permisos, fechaLima(new Date()));
    return { ok: true, estados: estadosDe(base, f.filtro, permisos, costosDe(base)) };
  } catch (e) {
    console.error("[getEstadoReportesAnuales] failed:", e instanceof Error ? e.message : "error");
    return { ok: false, error: "No se pudo revisar qué datos hay. Intenta de nuevo." };
  }
}
