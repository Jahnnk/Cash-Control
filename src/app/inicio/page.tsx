import { redirect } from "next/navigation";
import { getSessionRole, type SessionRole } from "@/lib/session-access";
import { getNombreSaludo } from "@/app/actions/panel-vista";
import { botonesPara, type PerfilPuerta, type Sede } from "@/lib/puerta";
import { getMisAcuerdos, getMisMenciones } from "@/app/actions/acuerdos";
import { pendientesParaInicio, type PendientesInicio } from "@/lib/acuerdos-inicio";
import { getAvisoPreciosPorRevisar } from "@/app/actions/precios-por-revisar";
import { getCotizacionesPorAprobar } from "@/app/actions/cotizador-aprobaciones";
import { PuertaVista } from "./puerta-vista";

export const dynamic = "force-dynamic";

const SEDE_POR_ID: Record<number, Sede> = { 1: "atelier", 2: "fonavi", 3: "centro" };

/** La sesión → qué botones ve. Sin sesión, el middleware ya lo mandó al login. */
function perfilDe(role: SessionRole): PerfilPuerta | null {
  if (!role) return null;
  switch (role.kind) {
    case "full": return role.finanzas ? { tipo: "finanzas" } : { tipo: "direccion" };
    case "admin": return SEDE_POR_ID[role.sede] ? { tipo: "admin", sede: SEDE_POR_ID[role.sede] } : null;
    case "verif": return SEDE_POR_ID[role.sede] ? { tipo: "verif", sede: SEDE_POR_ID[role.sede] } : null;
    case "highlight": return { tipo: "highlight" };
    case "equipo": return { tipo: "equipo" };
    case "lector": return { tipo: "lector" };
  }
}

/**
 * /inicio · Puerta única (Etapa 2 del mapa de sistemas, 21-nov-2026). La primera pantalla al entrar: el saludo y los
 * botones de cada persona, para todas las apps de Yayi's. La lista de quién ve qué vive en lib/puerta.ts.
 */
export default async function InicioPage() {
  const perfil = perfilDe(await getSessionRole());
  if (!perfil) redirect("/login");
  // Tareas pendientes de quien entra (9-dic-2026). El verificador no tiene tareas.
  const conTareas = perfil.tipo !== "verif";
  const [nombre, mis, coment, precios, porAprobar] = await Promise.all([
    getNombreSaludo(),
    conTareas ? getMisAcuerdos() : Promise.resolve(null),
    conTareas ? getMisMenciones() : Promise.resolve(null),
    // Precios por revisar (17-dic-2026): solo la dirección, que es quien cambia el precio de las recetas.
    perfil.tipo === "direccion" ? getAvisoPreciosPorRevisar() : Promise.resolve(null),
    // Cotizaciones que esperan el visto bueno (28-dic-2026): la action responde null a quien no decide.
    perfil.tipo === "direccion" ? getCotizacionesPorAprobar() : Promise.resolve(null),
  ]);
  // Comentarios nuevos (10-dic-2026): en cuántas tareas hay algo sin leer.
  const conComentarios = coment?.ok ? new Set(coment.menciones.map((m) => m.acuerdoId)).size : 0;
  const tareas: PendientesInicio | null = mis?.ok ? pendientesParaInicio(mis.acuerdos.filter((a) => !a.soyApoyo), mis.hoy, conComentarios) : null;
  const hrefTareas = perfil.tipo === "admin" ? `/${perfil.sede}/panel` : "/grupo/acuerdos";
  return <PuertaVista nombre={nombre} botones={botonesPara(perfil)} esDireccion={perfil.tipo === "direccion" || perfil.tipo === "finanzas"} tareas={tareas} hrefTareas={hrefTareas} precios={precios} porAprobar={porAprobar ?? []} />;
}
