"use client";

/**
 * Ficha → «¿Entera o por porciones?» (pedido de Jahnn, 11-dic-2026). Lo que deja UNA unidad de Atelier en la
 * cafetería según cómo se venda (entera a S/ 85 o en 8 porciones a S/ 12), con ganancia bruta, margen y food cost.
 * Se puede escribir otro precio para simular (no se guarda: el precio se cambia en la ruta de precios).
 * Datos: el viaje del producto (lib/productos/viaje-producto.ts).
 */

import { useEffect, useState } from "react";
import { getViajesProducto } from "@/app/actions/viaje-producto";
import { simularFormato, type FormatoViaje, type ViajeProducto } from "@/lib/productos/viaje-producto";

const s2 = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${(n * 100).toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const num = (s: string) => Number(s.replace(",", "."));

const titulo = (f: FormatoViaje, v: ViajeProducto) =>
  f.porciones > 1 ? `Venta por porciones (${f.porciones})` : v.formatos.some((o) => o.porciones > 1) ? "Venta entera" : f.nombre;

export function FormatosVenta({ refs }: { refs: (string | null)[] }) {
  const [viaje, setViaje] = useState<ViajeProducto | null>(null);
  const [precios, setPrecios] = useState<Record<string, string>>({});

  useEffect(() => {
    let vivo = true;
    const buscar = new Set(refs.filter((r): r is string => !!r));
    if (buscar.size === 0) return;
    void getViajesProducto().then((r) => {
      if (!vivo || !r.ok) return;
      const v = r.viajes.find((x) => buscar.has(x.atRef) || x.formatos.some((f) => buscar.has(f.ref)));
      if (!v) return;
      setViaje(v);
      setPrecios(Object.fromEntries(v.formatos.map((f) => [f.ref, String(f.cafeteria.precio)])));
    }).catch(() => {});
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se busca una vez por ficha
  }, [refs.join("|")]);

  if (!viaje || viaje.formatos.length === 0) return null;
  const filas = viaje.formatos.map((f) => {
    const p = num(precios[f.ref] ?? "");
    const precio = p > 0 ? p : f.cafeteria.precio;
    return { f, precio, simulado: precio !== f.cafeteria.precio, hoy: simularFormato(f, f.cafeteria.precio), r: simularFormato(f, precio) };
  });
  const mejor = filas.length > 1 ? filas.reduce((a, b) => (b.r.gana > a.r.gana ? b : a)) : null;

  return (
    <section className="rounded-xl border border-gray-200/80 p-3 sm:p-4 space-y-3" aria-label="Entera o por porciones">
      <div>
        <h3 className="text-sm font-semibold text-gray-900">¿Cómo deja más? Una unidad de Atelier en la cafetería</h3>
        <p className="text-xs text-gray-500">
          {viaje.atelier ? <>Atelier la vende a <b className="text-gray-700">{s2(viaje.atelier.precio)}</b>. </> : null}
          Costo = lo que paga la cafetería más lo que le agrega. Escribe otro precio para simular: no se guarda.
        </p>
      </div>
      <div className={`grid gap-3 ${filas.length > 1 ? "sm:grid-cols-2" : ""}`}>
        {filas.map(({ f, precio, simulado, hoy, r }) => {
          const pasa = r.foodCost > f.metaCafeteria + 1e-9;
          const dif = (a: number, b: number, fmt: (n: number) => string) => (simulado && Math.abs(a - b) > 1e-9 ? <span className={`ml-1 text-xs ${a > b ? "text-emerald-700" : "text-red-700"}`}>({a > b ? "+" : "−"}{fmt(Math.abs(a - b))})</span> : null);
          return (
            <div key={f.ref} className={`rounded-xl border p-3 space-y-2 ${mejor?.f.ref === f.ref ? "border-emerald-300 bg-emerald-50/40" : "border-gray-200"}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-gray-900">{titulo(f, viaje)}</p>
                {mejor?.f.ref === f.ref && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">deja más</span>}
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-600">
                {f.porciones > 1 ? "Precio por porción" : "Precio"} S/
                <input inputMode="decimal" value={precios[f.ref] ?? ""} onChange={(e) => setPrecios((x) => ({ ...x, [f.ref]: e.target.value }))}
                  aria-label={`Simular precio de ${titulo(f, viaje)}`}
                  className={`w-20 rounded-lg border px-2 py-1 text-sm tabular-nums ${simulado ? "border-amber-400 bg-amber-50" : "border-gray-300"}`} />
                {simulado && <button type="button" onClick={() => setPrecios((x) => ({ ...x, [f.ref]: String(f.cafeteria.precio) }))} className="text-primary underline decoration-dotted">volver a {s2(f.cafeteria.precio)}</button>}
              </label>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-gray-500">Venta{f.porciones > 1 ? ` (${f.porciones} × ${s2(precio)})` : ""}</dt>
                <dd className="text-right font-semibold tabular-nums text-gray-900">{s2(r.venta)}{dif(r.venta, hoy.venta, s2)}</dd>
                <dt className="text-gray-500">Costo</dt>
                <dd className="text-right tabular-nums text-gray-700">{s2(r.costo)}</dd>
                <dt className="text-gray-500">Ganancia bruta</dt>
                <dd className="text-right font-semibold tabular-nums text-emerald-700">{s2(r.gana)}{dif(r.gana, hoy.gana, s2)}</dd>
                <dt className="text-gray-500">Margen bruto</dt>
                <dd className="text-right font-semibold tabular-nums text-emerald-700">{pct(r.margen)}{dif(r.margen, hoy.margen, pct)}</dd>
                <dt className="text-gray-500">Food cost</dt>
                <dd className={`text-right tabular-nums ${pasa ? "font-semibold text-red-700" : "text-gray-700"}`} title={`Meta: hasta ${pct(f.metaCafeteria)}`}>{pct(r.foodCost)} <span className="text-[11px] text-gray-400">meta {pct(f.metaCafeteria)}</span></dd>
                <dt className="text-gray-500">Grupo (Atelier + cafetería)</dt>
                <dd className="text-right tabular-nums text-gray-700">{s2(r.ganaGrupo)}{dif(r.ganaGrupo, hoy.ganaGrupo, s2)}</dd>
              </dl>
            </div>
          );
        })}
      </div>
      {mejor && filas.length > 1 && (
        <p className="text-xs text-gray-600">
          Por porciones vs entera: {(() => {
            const e = filas.find((x) => x.f.porciones === 1), p = filas.find((x) => x.f.porciones > 1);
            if (!e || !p) return null;
            const d = p.r.gana - e.r.gana;
            return <>cada unidad deja <b className={d >= 0 ? "text-emerald-700" : "text-red-700"}>{s2(Math.abs(d))} {d >= 0 ? "más" : "menos"}</b> vendida en porciones.</>;
          })()}
        </p>
      )}
    </section>
  );
}
