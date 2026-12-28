"use client";

/** Armar un pedido o una lista de precios B2B. El servidor vuelve a leer los precios y suma otra vez al guardar. */

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Search, Trash2 } from "lucide-react";
import { getProductosB2B, guardarCotizacionB2B, type ProductoListaB2B } from "@/app/actions/cotizador-b2b";
import { subtotal, totalB2B, type TipoB2B, type VistaB2B } from "@/lib/cotizador/b2b";
import { soles } from "@/lib/cotizador/mensaje";
import { margen, METAS } from "@/lib/precios-sugeridos";
import { buscador } from "@/lib/productos/busqueda";
import { useToast } from "@/components/toast-provider";
import { getToday } from "@/lib/utils";
import { CamposCargos, cargosListos, escribirCargos, faltaCargo, type CargosEscritos } from "./cargos";
import { sumarSoles, totalCargos } from "@/lib/cotizador/cargos";
import { CAMPO, Campo, PRINCIPAL, SECUNDARIO, Tarjeta } from "./piezas";

type Item = { ref: string; cantidad: string; precio: string };
const num = (s: string) => Number(s.replace(",", "."));

export function FormularioB2B({ origen, duplicar, onListo, onVolver }: { origen: VistaB2B | null; duplicar: boolean; onListo: (c: VistaB2B) => void; onVolver: () => void }) {
  const { showToast } = useToast();
  const editando = origen && !duplicar ? origen : null;
  const [productos, setProductos] = useState<ProductoListaB2B[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoB2B>(origen?.tipo ?? "pedido");
  const [cliente, setCliente] = useState(origen?.cliente ?? "");
  const [ruc, setRuc] = useState(origen?.ruc ?? "");
  const [contacto, setContacto] = useState(origen?.contacto ?? "");
  const [entrega, setEntrega] = useState(editando?.entrega ?? "");
  const [lugar, setLugar] = useState(origen?.lugar ?? "");
  // Al duplicar se vuelve al precio de lista de hoy: una rebaja aprobada valía para esa cotización.
  const [items, setItems] = useState<Item[]>(() => (origen?.lineas ?? []).map((l) => ({ ref: l.ref, cantidad: l.cantidad ? String(l.cantidad) : "", precio: editando && l.precio !== l.lista ? String(l.precio) : "" })));
  const [q, setQ] = useState("");
  const [cargos, setCargos] = useState<CargosEscritos>(() => escribirCargos(origen?.cargos));
  const [nota, setNota] = useState(editando?.solicitudNota ?? "");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    void getProductosB2B().catch(() => ({ ok: false as const, error: "No pude abrir el formulario. Revisa tu internet." })).then((r) => {
      if (!vivo) return;
      if (r.ok) setProductos(r.productos); else setError(r.error);
    });
    return () => { vivo = false; };
  }, []);

  const pedido = tipo === "pedido";
  const porRef = useMemo(() => new Map((productos ?? []).map((p) => [p.ref, p])), [productos]);
  const hallados = useMemo(() => {
    if (!q.trim()) return [];
    const va = buscador(q);
    return (productos ?? []).filter((p) => !items.some((i) => i.ref === p.ref) && va(p.nombre, p.categoria)).slice(0, 12);
  }, [q, productos, items]);
  const faltan = (productos ?? []).filter((p) => !items.some((i) => i.ref === p.ref));
  const direccion = (productos ?? []).some((p) => p.costo !== undefined);

  const lineas = items.map((i) => {
    const p = porRef.get(i.ref);
    const precio = i.precio.trim() ? num(i.precio) : p?.precio ?? 0;
    return { i, p, precio, cantidad: pedido ? Number(i.cantidad) || 0 : null, bajo: !!p && precio < p.precio };
  });
  const bajo = lineas.some((l) => l.bajo);
  const total = lineas.every((l) => Number.isFinite(l.precio)) ? sumarSoles(totalB2B(lineas), pedido ? totalCargos(cargosListos(cargos), 1) : 0) : 0;
  const falta = !cliente.trim() ? "Falta el nombre del cliente."
    : ruc.trim() && !/^\d{11}$/.test(ruc.trim()) ? "El RUC tiene 11 números."
    : pedido && !entrega ? "Falta la fecha de entrega."
    : items.length === 0 ? "Agrega al menos un producto."
    : lineas.some((l) => !l.p) ? "Quita los productos que ya no tienen precio B2B."
    : lineas.some((l) => !(l.precio > 0)) ? "Revisa los precios."
    : pedido && lineas.some((l) => !Number.isInteger(l.cantidad) || l.cantidad! < 1) ? "Escribe la cantidad de cada producto."
    : pedido ? faltaCargo(cargos) : null;

  const cambiar = (ref: string, x: Partial<Item>) => setItems((xs) => xs.map((i) => (i.ref === ref ? { ...i, ...x } : i)));
  const agregar = (ps: ProductoListaB2B[]) => setItems((xs) => [...xs, ...ps.map((p) => ({ ref: p.ref, cantidad: "", precio: "" }))]);

  async function guardar() {
    setGuardando(true);
    const r = await guardarCotizacionB2B({
      tipo, cliente, ruc: ruc.trim() || null, contacto: contacto || null, entrega: pedido ? entrega : null, lugar: lugar || null,
      items: items.map((i) => ({ ref: i.ref, cantidad: pedido ? Number(i.cantidad) : null, precio: i.precio.trim() ? num(i.precio) : null })),
      cargos: pedido ? cargosListos(cargos) : [],
      id: editando?.id ?? null, version: editando?.version, pedirAprobacion: bajo, nota,
    }).catch(() => ({ ok: false as const, error: "No pude guardar. Revisa tu internet y reintenta." }));
    setGuardando(false);
    if (!r.ok) { showToast(r.error, "error"); return; }
    showToast(r.cotizacion.estado === "por_aprobar" ? "Enviada a Jahnn para aprobar" : "Cotización guardada");
    onListo(r.cotizacion);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-primary"><ArrowLeft className="h-4 w-4" />Cotizaciones</button>
      <h1 className="text-xl font-bold text-gray-900">{editando ? `Cambiar ${editando.numero}` : duplicar ? "Nueva cotización parecida" : "Nueva cotización B2B"}</h1>
      {error ? <Tarjeta><p className="text-center text-sm text-gray-600">{error}</p></Tarjeta> : (
        <>
          <Tarjeta titulo="¿Qué necesita el cliente?">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de cotización">
              {([["pedido", "Pedido", "Con cantidades y total"], ["lista", "Lista de precios", "Solo el precio por unidad"]] as const).map(([k, t, d]) => (
                <button key={k} type="button" aria-pressed={tipo === k} onClick={() => setTipo(k)} className={`rounded-lg border p-3 text-left ${tipo === k ? "border-primary bg-primary-50" : "border-gray-300 bg-white hover:bg-gray-50"}`}>
                  <span className={`block text-sm font-semibold ${tipo === k ? "text-primary" : "text-gray-900"}`}>{t}</span><span className="block text-xs text-gray-500">{d}</span>
                </button>
              ))}
            </div>
          </Tarjeta>
          <Tarjeta titulo="El cliente">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta="Cliente"><input value={cliente} maxLength={100} onChange={(e) => setCliente(e.target.value)} className={CAMPO} placeholder="Empresa o persona" /></Campo>
              <Campo etiqueta="RUC (opcional)"><input value={ruc} inputMode="numeric" maxLength={11} onChange={(e) => setRuc(e.target.value.replace(/\D/g, ""))} className={CAMPO} /></Campo>
              <Campo etiqueta="Contacto (opcional)"><input value={contacto} maxLength={100} onChange={(e) => setContacto(e.target.value)} className={CAMPO} placeholder="Nombre, celular o correo" /></Campo>
              {pedido && <Campo etiqueta="Fecha de entrega"><input type="date" value={entrega} min={getToday()} onChange={(e) => setEntrega(e.target.value)} className={CAMPO} /></Campo>}
              <Campo etiqueta="Lugar de entrega (opcional)"><input value={lugar} maxLength={150} onChange={(e) => setLugar(e.target.value)} className={CAMPO} /></Campo>
            </div>
          </Tarjeta>
          <Tarjeta titulo="Los productos">
            {!productos ? <p className="text-sm text-gray-500">Cargando los precios B2B…</p> : (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar un producto de Atelier" aria-label="Buscar un producto de Atelier" className={`${CAMPO} pl-9`} />
                </div>
                {q.trim() && (
                  <div className="mt-2 max-h-60 divide-y divide-gray-100 overflow-auto rounded-lg border border-gray-200 bg-white">
                    {hallados.map((p) => (
                      <button key={p.ref} type="button" onClick={() => { agregar([p]); setQ(""); }} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-gray-50">
                        <span className="min-w-0 text-sm text-gray-900">{p.nombre} <span className="text-xs text-gray-400">· {p.categoria}</span></span><span className="shrink-0 text-xs text-gray-500">{soles(p.precio)}</span>
                      </button>
                    ))}
                    {hallados.length === 0 && <div className="px-3 py-2.5 text-xs text-gray-500">No lo encuentro. Puede que ya lo agregaste o que todavía no tenga precio B2B.</div>}
                  </div>
                )}
                {!pedido && faltan.length > 0 && <button type="button" onClick={() => agregar(faltan)} className={`${SECUNDARIO} mt-3`}>Agregar todos ({faltan.length})</button>}
                <ul className="mt-3 divide-y divide-gray-100">
                  {lineas.map(({ i, p, precio, cantidad, bajo: b }) => (
                    <li key={i.ref} className="py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 text-sm font-medium text-gray-900">{p?.nombre ?? origen?.lineas.find((l) => l.ref === i.ref)?.nombre ?? i.ref}{!p && <span className="ml-1 text-xs font-normal text-red-700">ya no tiene precio B2B</span>}</div>
                        <button type="button" onClick={() => setItems((xs) => xs.filter((x) => x.ref !== i.ref))} className="-mt-1 rounded-lg p-2 text-gray-400 hover:text-red-600" aria-label={`Quitar ${p?.nombre ?? i.ref}`}><Trash2 className="h-4 w-4" /></button>
                      </div>
                      {p && (
                        <div className="mt-1 flex flex-wrap items-end gap-3">
                          {pedido && <div className="w-24"><Campo etiqueta="Cantidad"><input type="number" inputMode="numeric" min={1} value={i.cantidad} onChange={(e) => cambiar(i.ref, { cantidad: e.target.value })} className={CAMPO} /></Campo></div>}
                          <div className="w-28"><Campo etiqueta="Precio (S/)"><input inputMode="decimal" value={i.precio} placeholder={p.precio.toFixed(2)} onChange={(e) => cambiar(i.ref, { precio: e.target.value })} className={`${CAMPO} ${b ? "border-red-400 text-red-700" : ""}`} /></Campo></div>
                          {pedido && <div className="ml-auto pb-2 text-right text-sm font-bold tabular-nums text-gray-900">{precio > 0 && cantidad ? soles(subtotal({ precio, cantidad })) : "—"}</div>}
                          {(b || p.costo !== undefined) && (
                            <p className="w-full text-xs text-gray-500">
                              {b && <span className="font-medium text-red-700">Lista: {soles(p.precio)}. </span>}
                              {p.costo !== undefined && <>Solo dirección: {p.costo === null ? "sin costo cargado" : `costo ${soles(p.costo)} · margen ${Math.round((margen(precio, p.costo) ?? 0) * 100)}% (meta ${METAS.margenB2B * 100}%)`}</>}
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {items.length === 0 && <p className="mt-1 text-sm text-gray-500">Busca un producto para agregarlo. Sale con su precio de lista.</p>}
              </>
            )}
          </Tarjeta>
          {pedido && <CamposCargos valor={cargos} onChange={setCargos} conPersonas={false} />}
          {pedido && items.length > 0 && (
            <div className="flex items-baseline justify-between rounded-xl bg-primary p-4 text-white"><span className="text-sm">Total <span className="text-white/75">con IGV incluido</span></span><span className="text-3xl font-bold tabular-nums">{soles(total)}</span></div>
          )}
          {bajo && !direccion && <Campo etiqueta="Hay un precio por debajo de la lista. ¿Por qué conviene? (la lee Jahnn)"><textarea value={nota} maxLength={300} rows={2} onChange={(e) => setNota(e.target.value)} className={CAMPO} /></Campo>}
          <button type="button" disabled={!!falta || guardando || !productos} onClick={() => void guardar()} className={`${PRINCIPAL} w-full`}>{bajo ? (direccion ? "Guardar con este precio" : "Pedir aprobación") : "Guardar y ver mensaje"}</button>
          {productos && falta && <p className="text-center text-xs text-gray-500">{falta}</p>}
        </>
      )}
    </div>
  );
}
