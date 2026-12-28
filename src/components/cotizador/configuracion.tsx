"use client";

/** Configuración del cotizador: solo Jahnn (el servidor lo vuelve a revisar al leer y al guardar). */

import { useEffect, useState } from "react";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { getConfigCotizador, guardarConfigCotizador, guardarTasaImpuesto, type ProductoLista } from "@/app/actions/cotizador";
import type { ConfigCotizador } from "@/lib/cotizador/config";
import { textoTasa, type TasaImpuesto } from "@/lib/tasa-impuesto";
import { fechaCorta } from "@/lib/cotizador/mensaje";
import { useToast } from "@/components/toast-provider";
import { CAMPO, Campo, PRINCIPAL, SECUNDARIO, SelectorProductosCarta, Tarjeta } from "./piezas";

export function ConfiguracionCotizador({ onVolver }: { onVolver: () => void }) {
  const { showToast } = useToast();
  const [c, setC] = useState<ConfigCotizador | null>(null);
  const [tasas, setTasas] = useState<TasaImpuesto[]>([]);
  const [productos, setProductos] = useState<ProductoLista[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [desde, setDesde] = useState("");
  const [tasa, setTasa] = useState("");

  useEffect(() => {
    let vivo = true;
    void getConfigCotizador().then((r) => {
      if (!vivo) return;
      if (r.ok) { setC(r.config); setTasas(r.tasas); setProductos(r.productos); } else setError(r.error);
    });
    return () => { vivo = false; };
  }, []);

  const pon = (x: Partial<ConfigCotizador>) => setC((y) => (y ? { ...y, ...x } : y));
  async function guardar() {
    if (!c) return;
    setGuardando(true);
    const r = await guardarConfigCotizador(c);
    setGuardando(false);
    showToast(r.ok ? "Configuración guardada. Vale para las cotizaciones nuevas." : r.error, r.ok ? "success" : "error");
  }
  async function ponerTasa() {
    const nueva = { desde, tasa: Math.round(Number(tasa.replace(",", ".")) * 100) / 10000 };
    const r = await guardarTasaImpuesto(nueva);
    if (!r.ok) { showToast(r.error, "error"); return; }
    setTasas((ts) => [...ts.filter((t) => t.desde !== desde), nueva].sort((a, b) => a.desde.localeCompare(b.desde)));
    setDesde(""); setTasa("");
    showToast("Tasa guardada");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-primary"><ArrowLeft className="h-4 w-4" />Cotizaciones</button>
      <h1 className="text-xl font-bold text-gray-900">Configuración del cotizador</h1>
      {error && <Tarjeta><p className="text-sm text-gray-600">{error}</p></Tarjeta>}
      {!c && !error && <Tarjeta><p className="text-sm text-gray-500">Cargando…</p></Tarjeta>}
      {c && (
        <>
          <h2 className="pt-2 text-base font-bold text-gray-900">Cafeterías: grupos</h2>
          <Tarjeta titulo="Descuento máximo por tamaño">
            <div className="space-y-2">
              {c.tramos.map((t, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                  <Campo etiqueta="Desde (personas)"><input type="number" inputMode="numeric" value={t.desde} disabled={i === 0} onChange={(e) => pon({ tramos: c.tramos.map((x, k) => (k === i ? { ...x, desde: Number(e.target.value) } : x)) })} className={`${CAMPO} disabled:bg-gray-50`} /></Campo>
                  <Campo etiqueta="Hasta este %"><input type="number" inputMode="decimal" value={t.descuento} onChange={(e) => pon({ tramos: c.tramos.map((x, k) => (k === i ? { ...x, descuento: Number(e.target.value) } : x)) })} className={CAMPO} /></Campo>
                  <button type="button" disabled={i === 0} onClick={() => pon({ tramos: c.tramos.filter((_, k) => k !== i) })} className="rounded-lg p-2.5 text-gray-400 hover:text-red-600 disabled:opacity-30" aria-label={`Quitar el tramo desde ${t.desde}`}><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
              <button type="button" onClick={() => pon({ tramos: [...c.tramos, { desde: c.tramos[c.tramos.length - 1].desde + 10, descuento: c.tramos[c.tramos.length - 1].descuento }] })} className={SECUNDARIO}><Plus className="h-4 w-4" />Otro tramo</button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="col-span-2"><Campo etiqueta="Beneficio de colaborador (%): reemplaza al descuento de grupo"><input type="number" inputMode="decimal" value={c.descuentoColaborador} onChange={(e) => pon({ descuentoColaborador: Number(e.target.value) })} className={`${CAMPO} sm:max-w-40`} /></Campo></div>
              <Campo etiqueta="Margen mínimo después de impuesto (%)"><input type="number" inputMode="decimal" value={c.margenMinimo} onChange={(e) => pon({ margenMinimo: Number(e.target.value) })} className={CAMPO} /></Campo>
              <Campo etiqueta="Vigencia (días)"><input type="number" inputMode="numeric" value={c.vigenciaDias} onChange={(e) => pon({ vigenciaDias: Number(e.target.value) })} className={CAMPO} /></Campo>
            </div>
          </Tarjeta>
          <Tarjeta titulo="Condiciones de la cotización">
            <div className="space-y-3">
              <Campo etiqueta="Generales"><textarea rows={2} maxLength={600} value={c.condiciones} onChange={(e) => pon({ condiciones: e.target.value })} className={CAMPO} /></Campo>
              <Campo etiqueta="Adelanto (vacío = no sale en el Word)"><textarea rows={2} maxLength={600} value={c.adelanto} onChange={(e) => pon({ adelanto: e.target.value })} className={CAMPO} /></Campo>
              <Campo etiqueta="Cancelación (vacío = no sale en el Word)"><textarea rows={2} maxLength={600} value={c.cancelacion} onChange={(e) => pon({ cancelacion: e.target.value })} className={CAMPO} /></Campo>
            </div>
          </Tarjeta>
          <Tarjeta titulo="Atajos">
            <div className="space-y-4">
              {c.atajos.map((a, i) => {
                const cambia = (x: Partial<typeof a>) => pon({ atajos: c.atajos.map((y, k) => (k === i ? { ...y, ...x } : y)) });
                return (
                  <div key={i} className="rounded-lg border border-gray-200 p-3">
                    <div className="mb-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                      <Campo etiqueta="Nombre"><input value={a.nombre} maxLength={40} onChange={(e) => cambia({ nombre: e.target.value })} className={CAMPO} /></Campo>
                      <Campo etiqueta="En el mensaje dice"><input value={a.texto} maxLength={80} onChange={(e) => cambia({ texto: e.target.value })} className={CAMPO} /></Campo>
                      <button type="button" onClick={() => pon({ atajos: c.atajos.filter((_, k) => k !== i) })} className="rounded-lg p-2.5 text-gray-400 hover:text-red-600" aria-label={`Quitar el atajo ${a.nombre}`}><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <SelectorProductosCarta productos={productos} refs={a.refs} onChange={(refs) => cambia({ refs })} etiqueta={`Buscar productos para ${a.nombre || "el atajo"}`} />
                  </div>
                );
              })}
              <button type="button" onClick={() => pon({ atajos: [...c.atajos, { nombre: "", texto: "", refs: [] }] })} className={SECUNDARIO}><Plus className="h-4 w-4" />Otro atajo</button>
            </div>
          </Tarjeta>
          <h2 className="pt-2 text-base font-bold text-gray-900">Atelier: clientes B2B</h2>
          <Tarjeta titulo="Condiciones para clientes B2B">
            <div className="space-y-3">
              <Campo etiqueta="Vigencia (días)"><input type="number" inputMode="numeric" value={c.b2b.vigenciaDias} onChange={(e) => pon({ b2b: { ...c.b2b, vigenciaDias: Number(e.target.value) } })} className={`${CAMPO} sm:max-w-40`} /></Campo>
              {([["pago", "Forma de pago"], ["entrega", "Entrega y pedido mínimo"], ["condiciones", "Otras condiciones"]] as const).map(([k, t]) => (
                <Campo key={k} etiqueta={`${t} (vacío = no sale en el Word)`}><textarea rows={2} maxLength={600} value={c.b2b[k]} onChange={(e) => pon({ b2b: { ...c.b2b, [k]: e.target.value } })} className={CAMPO} /></Campo>
              ))}
            </div>
          </Tarjeta>
          <button type="button" disabled={guardando} onClick={() => void guardar()} className={`${PRINCIPAL} w-full`}>Guardar configuración</button>
          <Tarjeta titulo="Impuesto (IGV) según la fecha del evento o de la entrega">
            <ul className="mb-3 divide-y divide-gray-100 text-sm">{tasas.map((t) => <li key={t.desde} className="flex justify-between py-1.5"><span className="text-gray-600">Desde el {fechaCorta(t.desde)}</span><b>{textoTasa(t.tasa)}</b></li>)}</ul>
            <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Campo etiqueta="Rige desde"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={CAMPO} /></Campo>
              <Campo etiqueta="Tasa (%)"><input inputMode="decimal" value={tasa} onChange={(e) => setTasa(e.target.value)} className={CAMPO} placeholder="15" /></Campo>
              <button type="button" disabled={!desde || !tasa.trim()} onClick={() => void ponerTasa()} className={`${SECUNDARIO} col-span-2 sm:col-span-1`}>Guardar tasa</button>
            </div>
          </Tarjeta>
        </>
      )}
    </div>
  );
}
