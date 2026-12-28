import Link from "next/link";
import { Calculator, ChevronRight } from "lucide-react";
import type { PorAprobar } from "@/app/actions/cotizador-aprobaciones";
import { soles } from "@/lib/cotizador/mensaje";

/** Cotizaciones que esperan el visto bueno (28-dic-2026, pedido de Jahnn). Solo él. Cada una abre directo para aprobarla. */
export function AvisoCotizaciones({ filas }: { filas: PorAprobar[] }) {
  return (
    <section aria-label="Cotizaciones por aprobar" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-amber-600"><Calculator className="h-5 w-5" aria-hidden /></span>
        <p className="text-base font-bold text-gray-900">{filas.length === 1 ? "1 cotización espera tu visto bueno" : `${filas.length} cotizaciones esperan tu visto bueno`}</p>
      </div>
      <ul className="mt-3 space-y-2">
        {filas.slice(0, 4).map((f) => (
          <li key={f.id}>
            <Link href={`/grupo/cotizador?${f.atelier ? "ver=atelier&" : ""}id=${f.id}`} className="flex items-center gap-3 rounded-xl border border-amber-200 bg-white px-3 py-2.5 hover:border-amber-400">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-gray-900">{f.cliente} · {f.sede}</span>
                <span className="block text-xs text-gray-600">
                  {f.precio !== null && f.sugerido !== null ? `${soles(f.precio)} por persona (sugerido ${soles(f.sugerido)})` : "Precio por debajo de la lista"}
                  {f.total !== null ? ` · total ${soles(f.total)}` : ""} · pide {f.pide}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {filas.length > 4 && <Link href="/grupo/cotizador" className="mt-3 inline-block text-sm font-semibold text-amber-800 underline">Ver todas</Link>}
    </section>
  );
}
