/**
 * La meta de venta POR DÍA de una cafetería (12-dic-2026, Jahnn: «unificar en un solo lugar»).
 * No se escribe a mano: es la meta de ventas del mes (la misma del bono) ÷ los días que abre la sede.
 * Solo es una referencia para los semáforos del panel y la presentación semanal: NO entra en el bono.
 */

/** Desde este mes se calcula. Los anteriores conservan la que tenían: el pasado no se vuelve a medir. */
export const PRIMER_MES_META_DIARIA = "2026-12";

/**
 * ¿El día pausado fue de local CERRADO? La tabla solo guarda el motivo. Media jornada y cortes de luz
 * sí venden, y su venta suma a la meta: cuentan como día abierto.
 */
export function esDiaCerrado(motivo: string): boolean {
  const m = motivo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/\b(desde|hasta|medio|media|mediodia|temprano|tarde|noche)\b/.test(m)) return false;
  return /\b(cerrad[oa]s?|cerramos|no (se )?(abre|abrio|abrimos|atiende|atendio|atendemos))\b|\bvacaciones\b/.test(m);
}

export function diasAbiertos(mes: string, pausados: { fecha: string; motivo: string }[]): number {
  const [y, m] = mes.split("-").map(Number);
  const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cerrados = new Set(pausados.filter((p) => p.fecha.startsWith(`${mes}-`) && esDiaCerrado(p.motivo)).map((p) => p.fecha));
  return Math.max(1, total - cerrados.size);
}

export type MetaDiaria = { porDia: number; metaMes: number; dias: number };

/** null = no se calcula (mes anterior al cambio o sin meta): se usa la guardada. */
export function metaDiaria(mes: string, metaMes: number | null, pausados: { fecha: string; motivo: string }[]): MetaDiaria | null {
  if (mes < PRIMER_MES_META_DIARIA || metaMes === null || !(metaMes > 0)) return null;
  const dias = diasAbiertos(mes, pausados);
  return { porDia: Math.round((metaMes / dias) * 100) / 100, metaMes, dias };
}
