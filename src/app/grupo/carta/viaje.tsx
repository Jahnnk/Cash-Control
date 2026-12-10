"use client";

/**
 * La carta → «Viaje del producto» (pedido de Jahnn, 10-dic-2026): lo que hace Atelier, desde sus insumos hasta lo
 * que paga el cliente en la cafetería. Tres pasos por producto: Atelier → Cafetería → Grupo (las dos juntas).
 * Solo mira: los precios se cambian en la ficha (tocar el formato). Motor: lib/productos/viaje-producto.ts.
 */

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Loader2, Search } from "lucide-react";
import { getViajesProducto } from "@/app/actions/viaje-producto";
import { META_VIAJE, type FormatoViaje, type PasoViaje, type ViajeProducto } from "@/lib/productos/viaje-producto";
import { ORDEN_CARTA, tituloSeccion } from "@/lib/productos/carta-menu";

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const s2 = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Food cost y margen de un paso; rojo si el food cost pasa la meta. */
function Cifras({ p, meta }: { p: PasoViaje; meta: number }) {
  const pasa = p.foodCost > meta;
  return (
    <span className="inline-flex flex-wrap gap-x-3 text-xs">
      <span className={pasa ? "text-red-700 font-semibold" : "text-gray-700"} title={`Meta: hasta ${pct(meta)}`}>Food cost {pct(p.foodCost)}</span>
      <span className={pasa ? "text-red-700" : "text-emerald-700"}>Margen {pct(p.margen)}</span>
    </span>
  );
}

function Caja({ paso, titulo, children }: { paso: number; titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex-1 min-w-0 rounded-xl border border-gray-200 bg-white p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#004C40] mb-2">{paso}. {titulo}</p>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

/** «Entera» / «Porción · 8 por unidad» cuando hay los dos; si no, su nombre (o «Tal cual» si se vende igual). */
const etiquetaFormato = (f: FormatoViaje, v: ViajeProducto) => {
  if (f.porciones > 1) return `Porción · ${f.porciones} por unidad`;
  if (v.formatos.some((o) => o.porciones > 1)) return "Entera";
  return v.formatos.length > 1 ? f.nombre : "Tal cual";
};

function Tarjeta({ v, onAbrir }: { v: ViajeProducto; onAbrir: (ref: string) => void }) {
  // Lo que deja al Grupo cada unidad de Atelier, según cómo se venda (entera o en porciones).
  const porUnidad = v.formatos.map((f) => ({ f, deja: f.grupo.gana * f.porciones }));
  const mejor = porUnidad.length > 1 ? porUnidad.reduce((a, b) => (b.deja > a.deja ? b : a)) : null;
  const peor = mejor ? porUnidad.reduce((a, b) => (b.deja < a.deja ? b : a)) : null;
  return (
    <article className="rounded-2xl border border-gray-200/80 bg-gray-50/60 p-3 sm:p-4">
      <h3 className="text-[15px] font-semibold text-gray-900 mb-3">{v.nombre}</h3>
      <div className="flex flex-col lg:flex-row lg:items-stretch gap-2">
        <Caja paso={1} titulo="Atelier la hace">
          {v.atelier ? (
            <>
              <div className="text-sm text-gray-700">
                Insumos <b className="text-gray-900">{s2(v.atelier.costo)}</b>
                <span className="text-gray-400"> → </span>
                vende a la cafetería <b className="text-gray-900">{s2(v.atelier.precio)}</b>
              </div>
              <Cifras p={v.atelier} meta={META_VIAJE.atelier} />
            </>
          ) : <p className="text-xs text-amber-700">Falta el costo de Atelier: revisa su receta.</p>}
        </Caja>
        <ArrowRight className="hidden lg:block w-4 h-4 self-center shrink-0 text-gray-300" aria-hidden />
        <Caja paso={2} titulo="La cafetería la vende">
          {v.formatos.map((f) => (
            <button key={f.ref} type="button" onClick={() => onAbrir(f.ref)} className="block w-full text-left rounded-lg -mx-1 px-1 hover:bg-emerald-50/60">
              <div className="text-xs font-medium text-gray-900">{etiquetaFormato(f, v)}</div>
              <div className="text-sm text-gray-700">
                Le cuesta <b className="text-gray-900">{s2(f.cafeteria.costo)}</b>
                <span className="text-gray-400"> → </span>
                cliente paga <b className="text-gray-900">{s2(f.cafeteria.precio)}</b>
              </div>
              {f.agrega > 0.005 && <div className="text-[11px] text-gray-500">Compra a Atelier {s2(f.compra)} + agrega {s2(f.agrega)}</div>}
              <Cifras p={f.cafeteria} meta={f.metaCafeteria} />
            </button>
          ))}
        </Caja>
        <ArrowRight className="hidden lg:block w-4 h-4 self-center shrink-0 text-gray-300" aria-hidden />
        <Caja paso={3} titulo="Grupo: las dos juntas">
          {v.formatos.map((f) => (
            <div key={f.ref}>
              {v.formatos.length > 1 && <div className="text-xs font-medium text-gray-900">{etiquetaFormato(f, v)}</div>}
              <div className="text-sm text-gray-700">
                Insumos <b className="text-gray-900">{s2(f.grupo.costo)}</b>
                <span className="text-gray-400"> → </span>
                <b className="text-gray-900">{s2(f.grupo.precio)}</b>
              </div>
              <Cifras p={f.grupo} meta={META_VIAJE.grupo} />
              {f.porciones > 1 && <div className="text-[11px] text-gray-500">{f.porciones} × {s2(f.cafeteria.precio)} = {s2(f.porUnidadAtelier)} por unidad</div>}
            </div>
          ))}
        </Caja>
      </div>
      {mejor && peor && mejor.deja - peor.deja >= 0.5 && (
        <p className="mt-2 text-xs text-gray-600">
          Cada unidad de Atelier deja <b className="text-gray-900">{s2(mejor.deja - peor.deja)} más</b> vendida como «{etiquetaFormato(mejor.f, v)}» que como «{etiquetaFormato(peor.f, v)}».
        </p>
      )}
    </article>
  );
}

export function ViajeProductos({ onAbrir }: { onAbrir: (ref: string) => void }) {
  const [viajes, setViajes] = useState<ViajeProducto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    let vivo = true;
    void getViajesProducto().then((r) => { if (vivo) { if (r.ok) setViajes(r.viajes); else setError(r.error); } });
    return () => { vivo = false; };
  }, []);

  // Por sección, en el orden de la carta impresa (la del primer formato).
  const grupos = useMemo(() => {
    const t = sinTildes(q.trim());
    const m = new Map<string, ViajeProducto[]>();
    for (const v of viajes ?? []) {
      if (t && !sinTildes(`${v.nombre} ${v.formatos.map((f) => f.nombre).join(" ")}`).includes(t)) continue;
      const s = v.formatos[0]?.seccion ?? "Otros";
      m.set(s, [...(m.get(s) ?? []), v]);
    }
    const orden = (s: string) => { const i = (ORDEN_CARTA as readonly string[]).indexOf(s); return i < 0 ? 999 : i; };
    return [...m.entries()].sort((a, b) => orden(a[0]) - orden(b[0]));
  }, [viajes, q]);

  if (error) return <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>;
  if (!viajes) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Armando el viaje de cada producto…</p>;

  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-600 max-w-3xl">
        Lo que hace Atelier, desde sus insumos hasta lo que paga el cliente. <b>Food cost</b> = lo que cuesta ÷ el precio de venta; <b>margen</b> = lo que queda.
        En la cafetería, lo de Atelier cuenta a lo que se lo paga; en el Grupo, a lo que de verdad cuesta en insumos.
      </p>
      <label className="relative block max-w-sm">
        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar, ej. carrot"
          className="w-full border border-gray-200 rounded-xl pl-9 pr-3 py-2 text-sm" />
      </label>
      {grupos.length === 0 && <p className="text-sm text-gray-500">No hay productos con ese nombre.</p>}
      {grupos.map(([seccion, lista]) => (
        <section key={seccion} className="space-y-3">
          <h2 className="text-lg font-semibold text-[#004C40] border-b border-[#098B5F]/40 pb-1">{tituloSeccion(seccion)}</h2>
          {lista.map((v) => <Tarjeta key={v.atRef} v={v} onAbrir={onAbrir} />)}
        </section>
      ))}
      <p className="text-xs text-gray-500 leading-relaxed">
        Rojo = el food cost pasa la meta: Atelier hasta {pct(META_VIAJE.atelier)} (gana 60%), la cafetería hasta 55% en lo que compra a Atelier,
        el Grupo hasta {pct(META_VIAJE.grupo)}. Toca un formato para abrir su ficha y cambiar su precio.
      </p>
    </div>
  );
}
