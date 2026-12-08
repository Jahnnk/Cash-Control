import { redirect } from "next/navigation";

/**
 * Desde el 8-dic-2026 el Highlight ya no tiene pestaña propia (pedido de Jahnn: no duplicar apartados).
 * Estaba archivado desde el 20-nov-2026; su historial vive plegado y de solo lectura en Acuerdos y tareas.
 * La tabla `highlights` sigue intacta. Los enlaces viejos llegan allá, con el archivo abierto.
 */
export default function HighlightPage() {
  redirect("/grupo/acuerdos?vista=highlight");
}
