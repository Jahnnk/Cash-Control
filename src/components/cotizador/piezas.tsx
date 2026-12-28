"use client";

/** Piezas chicas del cotizador: estados, campos y el buscador de productos de la carta. */

import { useMemo, useState } from "react";
import { AlertTriangle, Search, X } from "lucide-react";
import type { ProductoLista } from "@/app/actions/cotizador";
import { NOMBRE_ESTADO, type Estado } from "@/lib/cotizador/reglas";
import { soles } from "@/lib/cotizador/mensaje";
import { buscador } from "@/lib/productos/busqueda";

export const CAMPO = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base sm:text-sm";
export const BOTON = "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
export const PRINCIPAL = `${BOTON} bg-primary text-white hover:bg-primary-light`;
export const SECUNDARIO = `${BOTON} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`;

const TONO: Record<Estado, string> = {
  borrador: "bg-gray-100 text-gray-700 border-gray-200",
  por_aprobar: "bg-amber-50 text-amber-800 border-amber-200",
  enviada: "bg-sky-50 text-sky-800 border-sky-200",
  aceptada: "bg-emerald-50 text-emerald-800 border-emerald-200",
  rechazada: "bg-red-50 text-red-800 border-red-200",
  vencida: "bg-orange-50 text-orange-800 border-orange-200",
};
export const PastillaEstado = ({ estado }: { estado: Estado }) => (
  <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONO[estado]}`}>{NOMBRE_ESTADO[estado]}</span>
);

export const Tarjeta = ({ titulo, children, accion }: { titulo?: string; children: React.ReactNode; accion?: React.ReactNode }) => (
  <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
    {titulo && <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-gray-900">{titulo}</h2>{accion}</div>}
    {children}
  </section>
);

export const Campo = ({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) => (
  <label className="block min-w-0"><span className="mb-1 block text-xs font-medium text-gray-700">{etiqueta}</span>{children}</label>
);

export const Avisos = ({ avisos }: { avisos: string[] }) => avisos.length === 0 ? null : (
  <ul className="space-y-1.5">
    {avisos.map((a) => (
      <li key={a} className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{a}</li>
    ))}
  </ul>
);

export const Linea = ({ k, v, fuerte }: { k: string; v: React.ReactNode; fuerte?: boolean }) => (
  <div className="flex items-baseline justify-between gap-3 py-1 text-sm"><span className="text-gray-600">{k}</span><span className={`text-right tabular-nums ${fuerte ? "font-bold text-gray-900" : "font-medium text-gray-800"}`}>{v}</span></div>
);

export const rangoSoles = (a: number, b: number) => (a === b ? soles(a) : `${soles(a)} a ${soles(b)}`);

/** Elegir varios productos de la carta: se busca, se toca y queda como etiqueta. */
export function SelectorProductosCarta({ productos, refs, onChange, mes, etiqueta }: { productos: ProductoLista[]; refs: string[]; onChange: (refs: string[]) => void; mes?: number | null; etiqueta: string }) {
  const [q, setQ] = useState("");
  const porRef = useMemo(() => new Map(productos.map((p) => [p.ref, p])), [productos]);
  const hallados = useMemo(() => {
    if (!q.trim()) return [];
    const va = buscador(q);
    return productos.filter((p) => !refs.includes(p.ref) && (!p.temporada || !mes || p.temporada.includes(mes)) && va(p.nombre, p.seccion)).slice(0, 12);
  }, [q, productos, refs, mes]);
  return (
    <div className="space-y-2">
      {refs.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {refs.map((r) => (
            <li key={r} className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary-50 py-1 pl-3 pr-1 text-xs font-medium text-primary">
              <span className="truncate">{porRef.get(r)?.nombre ?? "Ya no está en la carta"}</span>
              {porRef.has(r) && <span className="shrink-0 text-primary/60">{soles(porRef.get(r)!.precio)}</span>}
              <button type="button" onClick={() => onChange(refs.filter((x) => x !== r))} className="shrink-0 rounded-full p-1 hover:bg-primary-100" aria-label={`Quitar ${porRef.get(r)?.nombre ?? r}`}><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en la carta" aria-label={etiqueta} className={`${CAMPO} pl-9`} />
      </div>
      {q.trim() && (
        <div className="max-h-60 divide-y divide-gray-100 overflow-auto rounded-lg border border-gray-200 bg-white">
          {hallados.map((p) => (
            <button key={p.ref} type="button" onClick={() => { onChange([...refs, p.ref]); setQ(""); }} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-gray-50">
              <span className="min-w-0 text-sm text-gray-900">{p.nombre} <span className="text-xs text-gray-400">· {p.seccion}</span></span>
              <span className="shrink-0 text-xs text-gray-500">{soles(p.precio)}</span>
            </button>
          ))}
          {hallados.length === 0 && <div className="px-3 py-2.5 text-xs text-gray-500">No encuentro ese producto en la carta.</div>}
        </div>
      )}
    </div>
  );
}
