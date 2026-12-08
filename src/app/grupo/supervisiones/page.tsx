import { redirect } from "next/navigation";

/**
 * Desde el 8-dic-2026 las Supervisiones son una pestaña de Acuerdos y tareas (pedido de Jahnn: no duplicar
 * apartados). Misma consola y mismas tablas: el requisito del bono no cambia. Los enlaces viejos llegan allá.
 */
export default function SupervisionesPage() {
  redirect("/grupo/acuerdos?vista=supervisiones");
}
