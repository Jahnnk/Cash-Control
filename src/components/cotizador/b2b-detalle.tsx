"use client";

/** Una cotización B2B guardada: aprobación, mensaje, Word, PDF y seguimiento. */

import { useState } from "react";
import { ArrowLeft, Check, Copy, Pencil, Send, Undo2, X } from "lucide-react";
import { cambiarEstadoB2B, eliminarCotizacionB2B, resolverAprobacionB2B, type AccionB2B } from "@/app/actions/cotizador-b2b";
import { subtotal, type VistaB2B } from "@/lib/cotizador/b2b";
import { fechaCorta, soles } from "@/lib/cotizador/mensaje";
import { METAS } from "@/lib/precios-sugeridos";
import { useToast } from "@/components/toast-provider";
import { Aprobacion, EnvioCliente, RespuestaJahnn } from "./envio";
import { Linea, PastillaEstado, PRINCIPAL, SECUNDARIO, Tarjeta } from "./piezas";
import { lineasCargo } from "@/lib/cotizador/cargos";
import { LineasCargos, NotaMargen } from "./cargos";
import { Eliminar } from "./eliminar";
import { avisarResuelta } from "./usar-por-aprobar";

type Respuesta = Awaited<ReturnType<typeof cambiarEstadoB2B>>;
const pct = (m: number | null) => (m === null ? "sin costo" : `${Math.round(m * 1000) / 10}%`);

export function DetalleB2B({ cotizacion: c, decide, eliminable, onCambio, onEditar, onDuplicar, onVolver }: {
  cotizacion: VistaB2B; decide: boolean; /** Si esta sesión puede eliminarla (el servidor lo vuelve a revisar). */ eliminable: boolean; onCambio: (c: VistaB2B) => void; onEditar: () => void; onDuplicar: () => void; onVolver: () => void;
}) {
  const { showToast } = useToast();
  const [ocupado, setOcupado] = useState(false);
  async function hacer(f: () => Promise<Respuesta>, listo: string) {
    setOcupado(true);
    const r = await f().catch((): Respuesta => ({ ok: false, error: "No se pudo. Revisa tu internet y reintenta." }));
    setOcupado(false);
    if (!r.ok) { showToast(r.error, "error"); return; }
    showToast(listo);
    onCambio(r.cotizacion);
  }
  const estado = (a: AccionB2B, listo: string) => void hacer(() => cambiarEstadoB2B(c.id, c.version, a), listo);
  const bajo = c.lineas.filter((l) => l.precio < l.lista);
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-primary"><ArrowLeft className="h-4 w-4" />Cotizaciones</button>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="text-xl font-bold text-gray-900">{c.cliente}</h1><PastillaEstado estado={c.estado} />
        <p className="w-full text-sm text-gray-500">{[c.numero, c.entrega ? `entrega ${fechaCorta(c.entrega)}` : "lista de precios", c.ruc && `RUC ${c.ruc}`, c.contacto, c.lugar].filter(Boolean).join(" · ")}</p>
      </div>
      {c.estado === "por_aprobar" && (
        <Aprobacion pide={`Pide bajar de la lista: ${bajo.map((l) => `${l.nombre} a ${soles(l.precio)} (lista ${soles(l.lista)})`).join("; ")}.`} nota={c.solicitudNota} autor={c.creadoPor}
          decide={decide} ocupado={ocupado} boton="Aprobar estos precios" onResolver={(si, r) => void hacer(() => resolverAprobacionB2B(c.id, c.version, si, r).finally(avisarResuelta), si ? "Aprobada" : "Devuelta sin aprobar")} />
      )}
      {c.aprobacion && c.estado !== "por_aprobar" && <RespuestaJahnn aprobacion={c.aprobacion} nota={c.respuestaNota} />}

      <Tarjeta titulo={c.tipo === "pedido" ? "El pedido" : "Lista de precios"}>
        <ul className="divide-y divide-gray-100">
          {c.lineas.map((l) => (
            <li key={l.ref} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 text-gray-900">{l.nombre}{l.cantidad !== null && <span className="block text-xs text-gray-500">{l.cantidad} × {soles(l.precio)}</span>}{l.precio < l.lista && <span className="block text-xs text-red-700">lista {soles(l.lista)}</span>}</span>
              <b className="shrink-0 tabular-nums text-gray-900">{soles(l.cantidad === null ? l.precio : subtotal(l))}</b>
            </li>
          ))}
        </ul>
        {c.cargos.length > 0 && <div className="divide-y divide-gray-100 border-t border-gray-100"><LineasCargos lineas={lineasCargo(c.cargos, 1)} /></div>}
        {c.total !== null && <div className="mt-3 flex items-baseline justify-between rounded-xl bg-primary p-4 text-white"><span className="text-sm">Total <span className="text-white/75">con IGV incluido ({c.impuesto})</span></span><span className="text-3xl font-bold tabular-nums">{soles(c.total)}</span></div>}
      </Tarjeta>

      {c.mensaje ? <EnvioCliente mensaje={c.mensaje} enlace={`/api/cotizaciones/b2b/${c.id}`} numero={c.numero} cliente={c.cliente} />
        : c.estado !== "por_aprobar" && <Tarjeta titulo="Todavía no se puede enviar"><p className="text-sm text-gray-600">{c.noExportable}</p></Tarjeta>}

      <Tarjeta titulo="Seguimiento">
        <div className="flex flex-wrap gap-2">
          {c.estado === "borrador" && c.mensaje && <button type="button" disabled={ocupado} onClick={() => estado("enviar", "Marcada como enviada")} className={PRINCIPAL}><Send className="h-4 w-4" />Ya la envié</button>}
          {c.estado === "enviada" && <button type="button" disabled={ocupado} onClick={() => estado("aceptar", "Marcada como aceptada")} className={PRINCIPAL}><Check className="h-4 w-4" />El cliente aceptó</button>}
          {(c.estado === "enviada" || c.estado === "vencida") && <button type="button" disabled={ocupado} onClick={() => estado("rechazar", "Marcada como rechazada")} className={SECUNDARIO}><X className="h-4 w-4" />No aceptó</button>}
          {(c.estado === "aceptada" || c.estado === "rechazada") && <button type="button" disabled={ocupado} onClick={() => estado("deshacer", "Volvió a enviada")} className={SECUNDARIO}><Undo2 className="h-4 w-4" />Deshacer</button>}
          {(c.estado === "borrador" || c.estado === "por_aprobar") && <button type="button" onClick={onEditar} className={SECUNDARIO}><Pencil className="h-4 w-4" />Cambiar</button>}
          <button type="button" onClick={onDuplicar} className={SECUNDARIO}><Copy className="h-4 w-4" />Duplicar</button>
        </div>
        <p className="mt-3 text-xs text-gray-500">Emitida el {fechaCorta(c.emitidaEl)}. Válida hasta el {fechaCorta(c.validaHasta)}.{c.estado === "vencida" ? " Duplícala para cotizar con los precios de hoy." : ""}</p>
        {eliminable && <Eliminar numero={c.numero} cliente={c.cliente} accion={() => eliminarCotizacionB2B(c.id, c.version)} onListo={onVolver} />}
      </Tarjeta>

      {c.interno && (
        <section className="rounded-xl border border-dashed border-primary-200 bg-primary-50/50 p-4">
          <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-primary">Solo dirección</h3>
          <div className="divide-y divide-primary-100">
            {c.tipo === "pedido" && <Linea k="Costo del pedido" v={c.interno.costoTotal === null ? "falta un costo" : soles(c.interno.costoTotal)} />}
            {c.tipo === "pedido" && <Linea k={`Margen del pedido (meta ${METAS.margenB2B * 100}%)`} v={pct(c.interno.margenTotal)} fuerte />}
          </div>
          {c.cargos.length > 0 && <NotaMargen />}
          <details className="mt-2 text-xs text-gray-600"><summary className="cursor-pointer font-medium">Costo y margen de cada producto</summary>
            <ul className="mt-1.5 space-y-0.5">{c.interno.lineas.map((l) => <li key={l.nombre} className="flex justify-between gap-3"><span>{l.nombre}</span><span className="tabular-nums">{l.costo === null ? "sin costo" : `${soles(l.costo)} · ${pct(l.margen)}`}</span></li>)}</ul>
          </details>
        </section>
      )}
    </div>
  );
}
