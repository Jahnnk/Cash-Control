"use client";

/**
 * Lista de recetas ordenada por categorías, con un buscador general (pedido de Jahnn, 26-nov-2026: «en lugar de una
 * lista grande de todas las recetas mezcladas, que estén ordenadas por categorías, pero con un buscador que encuentre
 * de una»). Sin búsqueda: cada categoría es un grupo plegado con su cantidad; «Archivados» va al final. Con búsqueda:
 * todos los resultados juntos (también los archivados), con su categoría al lado.
 */

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Search } from "lucide-react";
import { buscador } from "@/lib/productos/busqueda";
import { Pastilla, type Tono } from "@/components/productos/ui";

export type FilaLista = {
  clave: string;
  nombre: string;
  categoria: string | null;
  /** Texto extra donde buscar (nombre y sección en la carta…). */
  buscar?: string;
  /** Sus ingredientes: lo que solo coincide aquí sale aparte, en «También lo llevan». */
  ingredientes?: string[];
  archivada: boolean;
  /** El contenido de la fila (nombre, costo, botones). */
  contenido: ReactNode;
};

export const ARCHIVADOS = "Archivados";
/** Categorías de las recetas, tal como se guardan (las de Atelier vienen del Excel, en mayúsculas). */
export const CATEGORIAS_ATELIER = ["PANADERÍA", "PASTELERÍA", "EMPANADAS", "Sub-recetas", "INSUMOS / SUBRECETAS", "NUEVOS / PENDIENTES"];
export const CATEGORIAS_CAFETERIA = ["Sánguches", "Bebidas", "Desayunos", "Postres", "Bollería", "Adicionales", "Adicional GRAND", "Sub-recetas"];
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** «PANADERÍA» y «Panadería» son la misma; sin categoría = «Sin categoría». */
export function etiquetaCategoria(c: string | null | undefined): string {
  const t = (c ?? "").trim();
  if (!t) return "Sin categoría";
  if (t !== t.toUpperCase()) return t.charAt(0).toUpperCase() + t.slice(1);
  return t.toLowerCase().replace(/(^|[\s/(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

/**
 * Color por tipo, para distinguirlos de un vistazo (pedido de Jahnn, 29-nov-2026):
 * insumos (lo que Atelier hace para las cafeterías) en ámbar, sub-recetas en violeta, producto terminado en verde.
 */
export function tonoCategoria(c: string | null | undefined): Tono {
  const t = sinTildes(c ?? "").replace(/[\s-]/g, "");
  if (t.includes("insumo")) return "ambar";
  if (t.includes("subreceta") || t.includes("preparacion")) return "violeta";
  return "verde";
}
const PUNTO: Record<Tono, string> = {
  ambar: "bg-amber-400", violeta: "bg-violet-400", verde: "bg-emerald-500",
  rojo: "bg-red-400", gris: "bg-gray-300", azul: "bg-sky-400", marca: "bg-primary",
};

export function ListaPorCategorias({ filas, orden = [], placeholder }: {
  filas: FilaLista[];
  /** Categorías que van primero, en este orden (el resto, alfabético). */
  orden?: string[];
  placeholder: string;
}) {
  const [q, setQ] = useState("");
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const buscando = q.trim() !== "";
  const coincide = buscador(q);

  const grupos = useMemo(() => {
    const m = new Map<string, FilaLista[]>();
    for (const f of filas) {
      const g = f.archivada ? ARCHIVADOS : etiquetaCategoria(f.categoria);
      m.set(g, [...(m.get(g) ?? []), f]);
    }
    const pos = (g: string) => (g === ARCHIVADOS ? 999 : orden.findIndex((o) => sinTildes(o) === sinTildes(g)) + 1 || 500);
    return [...m.entries()]
      .map(([g, fs]) => [g, [...fs].sort((a, b) => a.nombre.localeCompare(b.nombre))] as const)
      .sort((a, b) => pos(a[0]) - pos(b[0]) || a[0].localeCompare(b[0]));
  }, [filas, orden]);

  const porNombre = (a: FilaLista, b: FilaLista) => Number(a.archivada) - Number(b.archivada) || a.nombre.localeCompare(b.nombre);
  const directo = (f: FilaLista) => coincide(f.nombre, f.buscar, etiquetaCategoria(f.categoria));
  const encontrados = !buscando ? [] : filas.filter(directo).sort(porNombre);
  // «croissant» también encuentra el sánguche que lo lleva (22-dic-2026): aparte, y diciendo qué ingrediente es.
  const loLlevan = !buscando ? [] : filas.filter((f) => !directo(f)).map((f) => ({ f, con: (f.ingredientes ?? []).filter((n) => coincide(n)) }))
    .filter((x) => x.con.length > 0).sort((a, b) => porNombre(a.f, b.f));

  const alternar = (g: string) => setAbiertos((s) => { const n = new Set(s); if (n.has(g)) n.delete(g); else n.add(g); return n; });

  return (
    <div className="space-y-3">
      <label className="relative block">
        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder}
          className="w-full border border-gray-200 rounded-xl pl-9 pr-3 py-2 text-sm" />
      </label>

      {buscando ? (
        <>
          <p className="text-[11px] text-gray-500">{encontrados.length === 0 ? (loLlevan.length > 0 ? "Ninguno por nombre o categoría" : "0 resultados") : encontrados.length === 1 ? "1 resultado" : `${encontrados.length} resultados`}</p>
          <ul className={`divide-y divide-gray-100 border border-gray-100 rounded-xl ${encontrados.length === 0 && loLlevan.length > 0 ? "hidden" : ""}`}>
            {encontrados.length === 0 && loLlevan.length === 0 && <li className="px-4 py-6 text-sm text-gray-500 text-center">Nada con ese nombre, categoría ni ingrediente.</li>}
            {encontrados.map((f) => (
              <li key={f.clave} className="px-4 py-2.5">
                <div className="mb-0.5"><Pastilla tono={f.archivada ? "gris" : tonoCategoria(f.categoria)}>{f.archivada ? ARCHIVADOS : etiquetaCategoria(f.categoria)}</Pastilla></div>
                {f.contenido}
              </li>
            ))}
          </ul>
          {loLlevan.length > 0 && (
            <>
              <p className="text-[11px] text-gray-500">También lo llevan como ingrediente · {loLlevan.length}</p>
              <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
                {loLlevan.map(({ f, con }) => (
                  <li key={f.clave} className="px-4 py-2.5">
                    <div className="mb-0.5 flex flex-wrap items-center gap-2">
                      <Pastilla tono={f.archivada ? "gris" : tonoCategoria(f.categoria)}>{f.archivada ? ARCHIVADOS : etiquetaCategoria(f.categoria)}</Pastilla>
                      <span className="text-[11px] text-gray-500">lleva {con.join(", ")}</span>
                    </div>
                    {f.contenido}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : (
        <div className="space-y-2">
          {grupos.map(([g, fs]) => {
            const abierto = abiertos.has(g);
            return (
              <div key={g} className={`rounded-xl border ${g === ARCHIVADOS ? "border-dashed border-gray-300" : "border-gray-200"}`}>
                <button type="button" onClick={() => alternar(g)} aria-expanded={abierto}
                  className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-gray-50 rounded-xl">
                  <span className={`inline-flex items-center gap-2 text-sm font-medium ${g === ARCHIVADOS ? "text-gray-500" : "text-gray-900"}`}>
                    <span aria-hidden className={`w-2.5 h-2.5 rounded-full ${g === ARCHIVADOS ? "bg-gray-300" : PUNTO[tonoCategoria(g)]}`} />
                    {g} <span className="text-xs font-normal text-gray-400">· {fs.length}</span>
                  </span>
                  <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${abierto ? "rotate-180" : ""}`} />
                </button>
                {abierto && (
                  <ul className="divide-y divide-gray-100 border-t border-gray-100">
                    {fs.map((f) => <li key={f.clave} className="px-4 py-2.5">{f.contenido}</li>)}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
