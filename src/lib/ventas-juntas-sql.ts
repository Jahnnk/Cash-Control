/**
 * Cuánto de lo que vende Atelier va a Fonavi y las ventas de cuando eran una sola empresa · LECTURA (servidor).
 * Fila «ventas_internas_atelier» de app_settings (27-dic-2026). Forma del dato: VentasInternas en lib/ventas-juntas.ts.
 * Sin la fila, la pantalla dice que falta el dato y no calcula nada.
 */

import { neon } from "@neondatabase/serverless";
import { leerVentasInternas, type VentasInternas } from "@/lib/ventas-juntas";

const sql = neon(process.env.DATABASE_URL!);
export const CLAVE_VENTAS_INTERNAS = "ventas_internas_atelier";

export async function ventasInternasAtelier(): Promise<VentasInternas | null> {
  try {
    const r = (await sql`SELECT value FROM app_settings WHERE key = ${CLAVE_VENTAS_INTERNAS}`) as { value: unknown }[];
    if (r.length === 0) return null;
    const v = leerVentasInternas(r[0].value);
    if (v === null) console.error(`[ventasInternasAtelier] «${CLAVE_VENTAS_INTERNAS}» no tiene la forma esperada`);
    return v;
  } catch (err) {
    console.error("[ventasInternasAtelier] no se pudo leer:", err);
    return null;
  }
}
