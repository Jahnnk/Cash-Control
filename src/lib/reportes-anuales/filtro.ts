/** Reportes anuales · filtros de sede y meses, siempre en hora de Lima. Puro. */

import { SEDES, type Filtro, type Permisos } from "./tipos";
import type { SessionRole } from "@/lib/session-access";

const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const FILTRO_INICIAL: Filtro = { sede: null, desde: "2026-01", hasta: "2026-12" };
const MAX_MESES = 24;

export const fechaLima = (ahora: Date) => ahora.toLocaleDateString("en-CA", { timeZone: "America/Lima" });
export const finDelMes = (mes: string) => {
  const [y, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export function mesesEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  for (let [y, m] = desde.split("-").map(Number); ;) {
    const mes = `${y}-${String(m).padStart(2, "0")}`;
    if (mes > hasta) return out;
    out.push(mes);
    if (++m > 12) { m = 1; y++; }
  }
}

export function leerFiltro(p: { sede?: string | null; desde?: string | null; hasta?: string | null }): { ok: true; filtro: Filtro } | { ok: false; error: string } {
  const desde = p.desde || FILTRO_INICIAL.desde, hasta = p.hasta || FILTRO_INICIAL.hasta;
  if (!MES_RE.test(desde) || !MES_RE.test(hasta)) return { ok: false, error: "Mes inválido." };
  if (desde > hasta) return { ok: false, error: "El mes inicial va antes que el mes final." };
  if (Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4)) > 2 || mesesEntre(desde, hasta).length > MAX_MESES) return { ok: false, error: `Elige como máximo ${MAX_MESES} meses.` };
  if (!p.sede || p.sede === "todas") return { ok: true, filtro: { sede: null, desde, hasta } };
  const s = SEDES.find((x) => String(x.id) === p.sede);
  return s ? { ok: true, filtro: { sede: s.id, desde, hasta } } : { ok: false, error: "Sede inválida." };
}

export const sedesDe = (f: Filtro) => SEDES.filter((s) => f.sede === null || s.id === f.sede);
/** Los meses del filtro que ya empezaron (en Lima). */
export const mesesConDatos = (f: Filtro, hoy: string) => mesesEntre(f.desde, f.hasta).filter((m) => m <= hoy.slice(0, 7));

/**
 * Qué puede descargar cada sesión (null = nada). Solo la dirección descarga: los administradores de sede no entran a
 * Grupo → Reportes y la llave de solo lectura no recibe archivos. La gerencia de finanzas no ve el Sistema de
 * Dirección, así que su archivo va sin metas ni objetivos.
 */
export function permisosDe(role: SessionRole): Permisos | null {
  if (role?.kind !== "full") return null;
  return { planilla: true, cajaDeudas: true, metas: !role.finanzas };
}
