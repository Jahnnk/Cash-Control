/**
 * TASA DE IMPUESTO A LA VENTA (IGV) CON FECHA DE VIGENCIA · MOTOR (puro). 27-dic-2026.
 *
 * Único lugar del sistema con la tasa: quien necesite el impuesto de una fecha usa `tasaEn`. Las filas viven en la
 * tabla `tasas_impuesto` (se leen con lib/tasa-impuesto-sql.ts) y las cambia solo Jahnn. Una tasa rige desde su fecha
 * hasta el día antes de la siguiente.
 */

export type TasaImpuesto = {
  /** YYYY-MM-DD: primer día en que rige. */
  desde: string;
  /** Fracción: 0.105 = 10.5%. */
  tasa: number;
};

/** La tasa que rige ese día, o null si no hay ninguna cargada para esa fecha (nunca se inventa una). */
export function tasaEn(tasas: TasaImpuesto[], fecha: string): number | null {
  let vigente: TasaImpuesto | null = null;
  for (const t of tasas) if (t.desde <= fecha && (!vigente || t.desde > vigente.desde)) vigente = t;
  return vigente ? vigente.tasa : null;
}

/** 0.105 → «10.5%». */
export const textoTasa = (tasa: number) => `${Math.round(tasa * 10000) / 100}%`;

export function validarTasa(t: { desde: string; tasa: number }): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.desde) || Number.isNaN(Date.parse(`${t.desde}T12:00:00Z`))) return "Elige desde qué día rige la tasa.";
  if (!Number.isFinite(t.tasa) || t.tasa < 0 || t.tasa >= 0.5) return "La tasa debe estar entre 0% y 50%.";
  return null;
}
