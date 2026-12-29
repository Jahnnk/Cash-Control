"use client";

/**
 * Ficha → «¿Entera o por porciones?» (pedido de Jahnn, 11-dic-2026). Lo que deja UNA unidad de Atelier en la
 * cafetería según cómo se venda (entera a S/ 85 o en 8 porciones a S/ 12), con ganancia bruta, margen y food cost.
 * Dos usos (11-dic-2026): simular (escribir otro precio: no se guarda) y, si se decide, «Fijar en la carta»
 * (cambia el precio de carta de ese formato, con confirmación).
 * Datos: el viaje del producto (lib/productos/viaje-producto.ts).
 *
 * Desde el 29-dic-2026 («veo demasiada información en una sola ficha»): solo sale cuando de verdad hay que elegir
 * entre entera y porciones, y plegado con la respuesta a la vista. Los productos hermanos (Bacon Melt, Mixto… del
 * mismo croissant) se comparan en La carta → Viaje del producto; su precio se simula en la ruta de la ficha.
 */

import { useState } from "react";
import { guardarPrecioVenta } from "@/app/actions/carta";
import { simularFormato, type FormatoViaje, type ViajeProducto } from "@/lib/productos/viaje-producto";

const s2 = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${(n * 100).toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const num = (s: string) => Number(s.replace(",", "."));

const titulo = (f: FormatoViaje, v: ViajeProducto) =>
  f.porciones > 1 ? `Venta por porciones (${f.porciones})` : v.formatos.some((o) => o.porciones > 1) ? "Venta entera" : f.nombre;

export function FormatosVenta({ viaje, puedeGuardar = false, onGuardado }: {
  viaje: ViajeProducto | null;
  /** Solo dirección puede fijar el precio. */
  puedeGuardar?: boolean;
  /** Se fijó un precio de carta (la ficha actualiza su ruta si es el mismo producto). */
  onGuardado?: (ref: string, precio: number) => void;
}) {
  const [precios, setPrecios] = useState<Record<string, string>>(() =>
    Object.fromEntries((viaje?.formatos ?? []).map((f) => [f.ref, String(f.cafeteria.precio)])));
  // El precio que está en la carta (cambia al fijar uno nuevo).
  const [base, setBase] = useState<Record<string, number>>(() =>
    Object.fromEntries((viaje?.formatos ?? []).map((f) => [f.ref, f.cafeteria.precio])));
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ ref: string; texto: string; ok: boolean } | null>(null);

  async function fijar(f: FormatoViaje, nombre: string, precio: number) {
    const antes = base[f.ref] ?? f.cafeteria.precio;
    if (!window.confirm(`¿Cambiar el precio de carta de «${nombre}» de ${s2(antes)} a ${s2(precio)}? Se guarda y reemplaza el precio en la carta.`)) return;
    setOcupado(f.ref); setAviso(null);
    const r = await guardarPrecioVenta({ campo: "carta", cartaRef: f.ref, precio });
    setOcupado(null);
    if (!r.ok) { setAviso({ ref: f.ref, texto: r.error, ok: false }); return; }
    setBase((b) => ({ ...b, [f.ref]: precio }));
    setPrecios((x) => ({ ...x, [f.ref]: String(precio) }));
    setAviso({ ref: f.ref, texto: `Guardado: ahora ${s2(precio)} en la carta.`, ok: true });
    onGuardado?.(f.ref, precio);
  }

  const hayEntera = viaje?.formatos.some((f) => f.porciones === 1), hayPorciones = viaje?.formatos.some((f) => f.porciones > 1);
  if (!viaje || !hayEntera || !hayPorciones) return null;
  const filas = viaje.formatos.map((f) => {
    const p = num(precios[f.ref] ?? "");
    const actual = base[f.ref] ?? f.cafeteria.precio;
    const precio = p > 0 ? p : actual;
    return { f, precio, actual, simulado: Math.abs(precio - actual) > 1e-9, hoy: simularFormato(f, actual), r: simularFormato(f, precio) };
  });
  const mejor = filas.reduce((a, b) => (b.r.gana > a.r.gana ? b : a));
  const entera = filas.find((x) => x.f.porciones === 1)!, enPorciones = filas.find((x) => x.f.porciones > 1)!;
  const dif = enPorciones.r.gana - entera.r.gana;

  return (
    <details className="group rounded-xl border border-gray-200/80">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5">
        <span className="text-[13px] font-semibold text-gray-900">¿Entera o por porciones?</span>
        <span className="text-right text-xs text-gray-500">
          {Math.abs(dif) < 0.005 ? "dejan lo mismo" : <>en porciones deja <b className={dif > 0 ? "text-emerald-700" : "text-red-700"}>{s2(Math.abs(dif))} {dif > 0 ? "más" : "menos"}</b></>}
          <span className="ml-1 text-primary group-open:hidden">· ver</span>
        </span>
      </summary>
      <div className="space-y-3 border-t border-gray-100 p-3">
        <p className="text-xs text-gray-500">
          {viaje.atelier ? <>Atelier la vende a <b className="text-gray-700">{s2(viaje.atelier.precio)}</b>. </> : null}
          Costo = lo que paga la cafetería más lo que le agrega. Escribe otro precio para simular: no se guarda hasta que tocas «Fijar en la carta».
        </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {filas.map(({ f, precio, actual, simulado, hoy, r }) => {
          const pasa = r.foodCost > f.metaCafeteria + 1e-9;
          const cambio = (a: number, b: number, fmt: (n: number) => string) => (simulado && Math.abs(a - b) > 1e-9 ? <span className={`ml-1 text-xs ${a > b ? "text-emerald-700" : "text-red-700"}`}>({a > b ? "+" : "−"}{fmt(Math.abs(a - b))})</span> : null);
          return (
            <div key={f.ref} className={`rounded-xl border p-3 space-y-2 ${mejor.f.ref === f.ref ? "border-emerald-300 bg-emerald-50/40" : "border-gray-200"}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-gray-900">{titulo(f, viaje)}</p>
                {mejor.f.ref === f.ref && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">deja más</span>}
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-600">
                {f.porciones > 1 ? "Precio por porción" : "Precio"} S/
                <input inputMode="decimal" value={precios[f.ref] ?? ""} onChange={(e) => setPrecios((x) => ({ ...x, [f.ref]: e.target.value }))}
                  aria-label={`Simular precio de ${titulo(f, viaje)}`}
                  className={`w-20 rounded-lg border px-2 py-1 text-sm tabular-nums ${simulado ? "border-amber-400 bg-amber-50" : "border-gray-300"}`} />
                {simulado && <button type="button" onClick={() => setPrecios((x) => ({ ...x, [f.ref]: String(actual) }))} className="text-primary underline decoration-dotted">volver a {s2(actual)}</button>}
              </label>
              {simulado && (
                <p className="text-[11px] text-amber-700">Simulación: en la carta sigue a {s2(actual)}.</p>
              )}
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-gray-500">Venta{f.porciones > 1 ? ` (${f.porciones} × ${s2(precio)})` : ""}</dt>
                <dd className="text-right font-semibold tabular-nums text-gray-900">{s2(r.venta)}{cambio(r.venta, hoy.venta, s2)}</dd>
                <dt className="text-gray-500">Costo</dt>
                <dd className="text-right tabular-nums text-gray-700">{s2(r.costo)}</dd>
                <dt className="text-gray-500">Ganancia bruta</dt>
                <dd className="text-right font-semibold tabular-nums text-emerald-700">{s2(r.gana)}{cambio(r.gana, hoy.gana, s2)}</dd>
                <dt className="text-gray-500">Margen bruto</dt>
                <dd className="text-right font-semibold tabular-nums text-emerald-700">{pct(r.margen)}{cambio(r.margen, hoy.margen, pct)}</dd>
                <dt className="text-gray-500">Food cost</dt>
                <dd className={`text-right tabular-nums ${pasa ? "font-semibold text-red-700" : "text-gray-700"}`} title={`Meta: hasta ${pct(f.metaCafeteria)}`}>{pct(r.foodCost)} <span className="text-[11px] text-gray-400">meta {pct(f.metaCafeteria)}</span></dd>
                <dt className="text-gray-500">Grupo (Atelier + cafetería)</dt>
                <dd className="text-right tabular-nums text-gray-700">{s2(r.ganaGrupo)}{cambio(r.ganaGrupo, hoy.ganaGrupo, s2)}</dd>
              </dl>
              {simulado && puedeGuardar && (
                <button type="button" disabled={ocupado !== null} onClick={() => void fijar(f, titulo(f, viaje), precio)}
                  className="w-full rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary-light disabled:opacity-50">
                  {ocupado === f.ref ? "Guardando…" : `Fijar ${s2(precio)} en la carta`}
                </button>
              )}
              {aviso?.ref === f.ref && <p className={`text-xs ${aviso.ok ? "text-emerald-700" : "text-red-700"}`}>{aviso.texto}</p>}
            </div>
          );
        })}
      </div>
      </div>
    </details>
  );
}
