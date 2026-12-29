"use server";

import { neon } from "@neondatabase/serverless";
import { getSessionRole } from "@/lib/session-access";
import { armarTarjetas, buscarTarjeta, type Tarjeta } from "@/lib/recetario";
import { leerFuentesRecetario } from "@/lib/recetario-sql";

const sql = neon(process.env.DATABASE_URL!);

/** La tarjeta de una receta para la vista previa: la misma con que se arma su Word (29-dic-2026). */
export async function getTarjetaReceta(ref: string): Promise<{ ok: true; tarjeta: Tarjeta } | { ok: false; error: string }> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return { ok: false, error: "Solo dirección." };
  try {
    const fuentes = await leerFuentesRecetario(sql);
    const tarjeta = buscarTarjeta(fuentes, armarTarjetas(fuentes), String(ref ?? ""));
    return tarjeta ? { ok: true, tarjeta } : { ok: false, error: "Esa receta todavía no tiene ingredientes en el sistema." };
  } catch (e) {
    console.error("[getTarjetaReceta]", e);
    return { ok: false, error: "No se pudo abrir la vista previa." };
  }
}
