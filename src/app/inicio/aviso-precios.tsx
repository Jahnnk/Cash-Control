import Link from "next/link";
import { ChevronRight, Tags } from "lucide-react";
import type { AvisoPrecios as Datos } from "@/app/actions/precios-por-revisar";

/**
 * Aviso de precios por revisar en la puerta (17-dic-2026, pedido de Jahnn): lo que se paga por un insumo se alejó de su
 * precio de receta y se mantiene. Solo la dirección. Lleva a Grupo → Insumos con la lista abierta.
 */
export function AvisoPrecios({ a }: { a: Datos }) {
  const signo = a.impactoMes >= 0 ? "+" : "−";
  return (
    <section aria-label="Precios por revisar" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-amber-600"><Tags className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold text-gray-900">
            {a.cantidad === 1 ? "1 precio de receta por revisar" : `${a.cantidad} precios de receta por revisar`}
            <span className="font-normal text-gray-600"> · {signo}S/ {Math.abs(a.impactoMes).toLocaleString("es-PE")} al mes</span>
          </p>
          <p className="mt-1 text-sm text-gray-700">
            {a.primeros.map((p) => `${p.nombre} ${p.diferenciaPct > 0 ? "+" : ""}${p.diferenciaPct}%`).join(" · ")}
            {a.cantidad > a.primeros.length ? ` · y ${a.cantidad - a.primeros.length} más` : ""}
          </p>
          <p className="mt-1 text-xs text-gray-500">Lo que se paga se alejó del precio de la receta y se mantiene. Tú decides: actualizar o es temporal.</p>
        </div>
      </div>
      <Link href="/grupo/insumos?ver=precios"
        className="mt-3 inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-700">
        Revisar precios<ChevronRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  );
}
