import { getFrescuraGrupo } from "@/app/actions/frescura";
import { getSeisCifras } from "@/app/actions/seis-cifras";
import { permisosDe } from "@/lib/reportes-anuales/filtro";
import { getSessionRole } from "@/lib/session-access";
import { GrupoReportesClient } from "./grupo-reportes-client";

export const dynamic = "force-dynamic";

export default async function GrupoReportesPage({ searchParams }: { searchParams: Promise<{ mes?: string; sede?: string; ventas?: string }> }) {
  // ?mes=2026-09 → los reportes de ese mes (igual que el dashboard). Sin parámetro: el mes en curso, según Lima.
  const { mes: pedido, sede: sedePedida, ventas } = await searchParams;
  const mesActual = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 7);
  const mes = pedido && /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) && pedido <= mesActual ? pedido : mesActual;
  // En paralelo: la frescura no debe retrasar el reporte, y si falla
  // la página sale igual (getFrescuraGrupo devuelve null, nunca lanza).
  const [frescura, cifras, role] = await Promise.all([getFrescuraGrupo(), getSeisCifras(mes), getSessionRole()]);
  // ?ventas=dia (desde el Dashboard): el detalle de ventas día por día viene abierto, con la sede pedida (sin sede = el Grupo).
  const ventasDia = ventas === "dia" ? { sede: [1, 2, 3].includes(Number(sedePedida)) ? Number(sedePedida) : null } : null;
  return (
    <GrupoReportesClient
      selectedMonth={mes}
      mesActual={mesActual}
      frescura={frescura}
      cifras={cifras.ok ? cifras.data : null}
      ventasDia={ventasDia}
      puedeDescargar={permisosDe(role) !== null}
    />
  );
}
