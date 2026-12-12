import Link from "next/link";
import { MatrizDecisionClient } from "./matriz-decision-client";
import { PreciosClient } from "./precios-client";
import { ObjetivosClient } from "./objetivos-client";
import { getSessionRole } from "@/lib/session-access";

export const dynamic = "force-dynamic";

const PESTANAS = [
  { id: "matriz", nombre: "Matriz de decisión" },
  { id: "precios", nombre: "Precios" },
  { id: "metas", nombre: "Objetivos mensuales" },
] as const;

/**
 * Grupo → Sistema de Dirección: tres pestañas («Control mensual» se quitó el 18-nov-2026, pedido de Jahnn;
 * sus datos siguen en la base).
 *   · Matriz de decisión: número → interpretación → acción para las preguntas del dueño.
 *   · Precios: la subida de precios en tres pasos (¿ya toca?, qué subir, prueba en una sede).
 *   · Objetivos mensuales (antes «Metas» y «Plan del mes», 6/7-dic-2026): el año elegido por trimestre, mes y sede,
 *     cada mes contra el año anterior (venta y EBITDA), la escalera del EBITDA, las palancas y la utilidad neta.
 * Asistentes externos (rol «lector», 12-dic-2026): solo Objetivos mensuales, para mirar (sin lápices ni simulador).
 * Lo demás, solo dirección: el middleware ya bloquea /grupo a las sesiones con alcance y cada
 * action re-verifica con requireFullSession.
 */
export default async function DireccionPage({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const [{ vista }, role] = await Promise.all([searchParams, getSessionRole()]);
  if (role?.kind === "lector") return <ObjetivosClient soloMirar />;
  const activa = vista === "precios" || vista === "metas" ? vista : "matriz";
  return (
    <div className="space-y-5">
      <nav className="inline-flex rounded-xl bg-gray-100 p-1 gap-1" aria-label="Sistema de Dirección">
        {PESTANAS.map((p) => (
          <Link key={p.id} href={p.id === "matriz" ? "/grupo/direccion" : `/grupo/direccion?vista=${p.id}`}
            aria-current={activa === p.id ? "page" : undefined}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${activa === p.id ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}>
            {p.nombre}
          </Link>
        ))}
      </nav>
      {activa === "precios" ? <PreciosClient /> : activa === "metas" ? <ObjetivosClient /> : <MatrizDecisionClient />}
    </div>
  );
}
