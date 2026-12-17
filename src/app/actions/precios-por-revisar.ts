"use server";

/**
 * Precios por revisar · Actions (17-dic-2026). Marcar un precio como temporal (no avisa por `DIAS_TEMPORAL` días) y el
 * aviso liviano del Inicio. El precio de la receta se cambia con guardarPrecioInsumo, como siempre. Solo dirección.
 */

import { neon } from "@neondatabase/serverless";
import { revalidatePath } from "next/cache";
import { getSessionRole } from "@/lib/session-access";
import { DIAS_TEMPORAL, sumarDias } from "@/lib/precios-por-revisar";
import { guardarTemporal, revisionLiviana } from "@/lib/precios-por-revisar-sql";

const sql = neon(process.env.DATABASE_URL!);
const hoyLima = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });

async function direccion(): Promise<string | null> {
  const role = await getSessionRole();
  if (role?.kind !== "full") return null;
  return role.nombre ?? (role.quien === "kelly" ? "Kelly" : "Jahnn");
}

/** «Es temporal»: no avisa de este insumo por 4 semanas. Con `temporal: false`, vuelve a avisar. */
export async function marcarPrecioTemporal(input: { origen: string; sku: string; precio: number; temporal: boolean }): Promise<{ ok: true; hasta: string | null } | { ok: false; error: string }> {
  const quien = await direccion();
  if (!quien) return { ok: false, error: "Solo dirección." };
  if (!input?.origen || !input?.sku) return { ok: false, error: "Falta el insumo." };
  const hoy = hoyLima();
  const hasta = input.temporal ? sumarDias(hoy, DIAS_TEMPORAL) : null;
  try {
    await guardarTemporal(sql, input.origen, input.sku, hasta ? { hasta, precio: Number(input.precio) || 0, por: quien } : null, hoy, quien);
  } catch (e) {
    console.error("[marcarPrecioTemporal] failed:", e);
    return { ok: false, error: "No se pudo guardar. Intenta de nuevo." };
  }
  revalidatePath("/grupo/insumos");
  revalidatePath("/inicio");
  return { ok: true, hasta };
}

export type AvisoPrecios = { cantidad: number; impactoMes: number; primeros: { nombre: string; diferenciaPct: number }[] };

/**
 * El aviso del Inicio: cuántos precios hay por revisar. Liviano: usa el gasto que guardó Insumos (no recalcula las
 * ventas). Sin gasto guardado o sin compras, null (no muestra nada).
 */
export async function getAvisoPreciosPorRevisar(): Promise<AvisoPrecios | null> {
  if (!(await direccion())) return null;
  try {
    const hoy = hoyLima();
    const lista = await revisionLiviana(sql, hoyLima());
    if (lista.length === 0) return null;
    return {
      cantidad: lista.length,
      impactoMes: Math.round(lista.reduce((t, x) => t + x.impactoMes, 0)),
      primeros: lista.slice(0, 3).map((x) => ({ nombre: x.nombre, diferenciaPct: x.diferenciaPct })),
    };
  } catch (e) {
    console.error("[getAvisoPreciosPorRevisar] failed:", e);
    return null;
  }
}
