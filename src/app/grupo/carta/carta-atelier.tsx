"use client";

/**
 * La carta → «Carta de Atelier» (pedido de Jahnn, 10-dic-2026): todo lo que vende Atelier con sus tres precios
 * (cafeterías, B2B y público). Lo que se crea con «Nuevo producto» / «Nueva receta» aparece solo.
 * Tocar un producto abre su receta en el mismo editor de Recetas y costos (ahí se cambian los precios).
 * Motor: lib/productos/carta-atelier.ts.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { getPreciosVenta, getRecetas } from "@/app/actions/recetas";
import { armarCartaAtelier, type Canal, type ProductoAtelier } from "@/lib/productos/carta-atelier";
import { etiquetaCategoria } from "@/app/grupo/recetas/lista-categorias";
import { EditorDesdeFicha } from "@/components/productos/editor-desde-ficha";

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const s2 = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

function CeldaCanal({ c, nota }: { c: Canal | null; nota?: string | null }) {
  if (!c) return <span className="text-gray-300">—</span>;
  const tono = c.enMeta === null ? "text-gray-500" : c.enMeta ? "text-emerald-700" : "text-amber-700";
  return (
    <span className="block">
      <span className="font-medium tabular-nums text-gray-900">{s2(c.precio)}</span>
      {c.margen !== null && (
        <span className={`block text-[11px] ${tono}`} title={c.meta ? `Meta: margen de ${pct(c.meta)}` : undefined}>
          margen {pct(c.margen)}{nota ? ` · ${nota}` : ""}
        </span>
      )}
    </span>
  );
}

export function CartaAtelier() {
  const [lista, setLista] = useState<ProductoAtelier[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const [r, p] = await Promise.all([getRecetas(), getPreciosVenta()]);
    if (!r.ok) { setError(r.error); return; }
    setLista(armarCartaAtelier(r.catalogo.efectivo, new Set(r.archivadas), p.ok ? p.precios : {}));
  }, []);
  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- carga al abrir */
    void cargar().catch(() => setError("No se pudo leer la carta de Atelier."));
  }, [cargar]);

  const grupos = useMemo(() => {
    const q = sinTildes(buscar.trim());
    const m = new Map<string, ProductoAtelier[]>();
    for (const p of lista ?? []) {
      if (q && !sinTildes(p.nombre).includes(q)) continue;
      const k = etiquetaCategoria(p.categoria);
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m.entries()];
  }, [lista, buscar]);

  if (error) return <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>;
  if (!lista) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Leyendo la carta de Atelier…</p>;

  const bajo = (f: (p: ProductoAtelier) => Canal | null) => lista.filter((p) => f(p)?.enMeta === false).length;
  const sinPrecio = lista.filter((p) => !p.cafeterias && !p.b2b && !p.publico).length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 space-y-1">
        <p>
          <b className="text-gray-900">{lista.length}</b> productos de Atelier.
          Debajo de la meta: <b className="text-amber-700">{bajo((p) => p.cafeterias)}</b> a cafeterías (60%) y <b className="text-amber-700">{bajo((p) => p.b2b)}</b> en B2B (75%).
          {sinPrecio > 0 && <> Sin ningún precio: <b>{sinPrecio}</b>.</>}
        </p>
        <p className="text-xs text-gray-500">Toca un producto para abrir su receta y cambiar sus precios. El público es lo que cobra la cafetería.</p>
      </div>

      <label className="relative block max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar producto" className="w-full rounded-xl border border-gray-300 pl-9 pr-3 py-2 text-sm" />
      </label>

      {grupos.map(([cat, ps]) => (
        <section key={cat} className="rounded-2xl border border-gray-200 bg-white overflow-x-auto">
          <h3 className="px-4 pt-3 text-sm font-semibold text-[#004C40]">{cat} <span className="font-normal text-gray-400">· {ps.length}</span></h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-gray-500">
                <th className="px-4 py-2 text-left font-medium">Producto</th>
                <th className="px-2 py-2 text-right font-medium">Costo</th>
                <th className="px-2 py-2 text-left font-medium">A cafeterías</th>
                <th className="px-2 py-2 text-left font-medium">B2B</th>
                <th className="px-4 py-2 text-left font-medium">Público</th>
              </tr>
            </thead>
            <tbody>
              {ps.map((p) => (
                <tr key={p.ref} onClick={() => setAbierta(p.ref)} className="border-t border-gray-100 cursor-pointer hover:bg-emerald-50/40 align-top">
                  <td className="px-4 py-2 text-gray-900">{p.nombre}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-gray-700">{p.costo > 0 ? s2(p.costo) : "—"}</td>
                  <td className="px-2 py-2"><CeldaCanal c={p.cafeterias} /></td>
                  <td className="px-2 py-2"><CeldaCanal c={p.b2b} nota={p.b2b?.deByte ? "de Byte" : null} /></td>
                  <td className="px-4 py-2 tabular-nums text-gray-900">{p.publico ? s2(p.publico) : <span className="text-gray-300">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {grupos.length === 0 && <p className="text-sm text-gray-500">Ningún producto con ese nombre.</p>}

      {abierta && (
        <EditorDesdeFicha sede="atelier" recetaRef={abierta} onCerrar={() => setAbierta(null)}
          onGuardada={() => { setAbierta(null); void cargar(); }} />
      )}
    </div>
  );
}
