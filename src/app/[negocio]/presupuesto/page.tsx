import { notFound } from "next/navigation";
import { PresupuestoVista } from "@/components/presupuesto/presupuesto-vista";
import { GastosDelMes } from "@/components/presupuesto/gastos-del-mes";
import { SeccionDesplegable } from "@/components/productos/ui";

export const dynamic = "force-dynamic";

const SEDE: Record<string, number> = { atelier: 1, fonavi: 2, centro: 3 };

/** Presupuesto de una sede: su parte del presupuesto de la empresa (Grupo → Presupuesto tiene las tres). */
export default async function PresupuestoPage({ params }: { params: Promise<{ negocio: string }> }) {
  const { negocio } = await params;
  const id = SEDE[negocio];
  if (!id) notFound();
  // 8-dic-2026: «Gastos del mes» arriba; el detalle por área y el editor, plegados.
  return (
    <div className="space-y-5">
      <GastosDelMes sedeFija={id} />
      <div className="max-w-6xl">
        <SeccionDesplegable titulo="Detalle por área · armar y aprobar el presupuesto">
          <PresupuestoVista sedeFija={id} />
        </SeccionDesplegable>
      </div>
    </div>
  );
}
