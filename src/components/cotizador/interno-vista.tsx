"use client";

/** Costos y ganancia: solo se dibuja si el servidor los mandó, y el servidor solo los manda a la dirección. */

import type { DetalleInterno } from "@/lib/cotizador/vista";
import { fechaCorta, soles } from "@/lib/cotizador/mensaje";
import { Linea, rangoSoles } from "./piezas";

export function InternoVista({ interno, personas, nota }: { interno: DetalleInterno; personas: number; nota?: React.ReactNode }) {
  const r = interno.resultado;
  return (
    <section className="rounded-xl border border-dashed border-primary-200 bg-primary-50/50 p-4">
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-primary">Solo dirección</h3>
      {!r ? <p className="text-sm text-gray-700">Falta el costo de un producto: no se puede calcular el margen.</p> : (
        <div className="divide-y divide-primary-100">
          <Linea k="Costo por persona" v={rangoSoles(r.costoMin, r.costoMax)} />
          <Linea k="Queda por persona" v={rangoSoles(r.quedaMin, r.quedaMax)} />
          <Linea k={`Queda del grupo (${personas})`} v={rangoSoles(r.quedaGrupoMin, r.quedaGrupoMax)} fuerte />
          <Linea k={`Margen (mínimo ${interno.margenMinimo}%)`} v={<span className={r.margenMin < interno.margenMinimo ? "text-red-700" : undefined}>{r.margenMin}% a {r.margenMax}%</span>} />
          {r.quedaReal !== null && <Linea k="Queda de verdad, con lo elegido" v={`${soles(r.quedaReal)} · ${r.margenReal}%`} fuerte />}
        </div>
      )}
      {nota}
      <details className="mt-2 text-xs text-gray-600">
        <summary className="cursor-pointer font-medium">Costo de cada producto{interno.viejos.length > 0 ? " y precios de insumos por revisar" : ""}</summary>
        <ul className="mt-1.5 space-y-0.5">
          {interno.costos.map((c) => <li key={c.nombre} className="flex justify-between gap-3"><span>{c.nombre}</span><span className="tabular-nums">{c.costo === null ? "sin costo" : soles(c.costo)}</span></li>)}
        </ul>
        {interno.viejos.length > 0 && <p className="mt-2">Con más de 30 días: {interno.viejos.map((v) => `${v.nombre} (${fechaCorta(v.fecha)})`).join(", ")}.</p>}
      </details>
    </section>
  );
}
