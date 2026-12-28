"use client";

/** Una cotización guardada: mensaje, Word, PDF, aprobación, estados, cantidades por opción y lista para cocina. */

import { useState } from "react";
import { ArrowLeft, Check, ClipboardCopy, Copy, FileDown, FileText, Loader2, Pencil, Send, Undo2, X } from "lucide-react";
import { aceptarCotizacion, cambiarEstadoCotizacion, resolverAprobacion } from "@/app/actions/cotizador";
import type { VistaCotizacion } from "@/lib/cotizador/vista";
import type { Elecciones } from "@/lib/cotizador/calculo";
import { fechaCorta, soles } from "@/lib/cotizador/mensaje";
import { nombreArchivo } from "@/lib/cotizador/reglas";
import { useToast } from "@/components/toast-provider";
import { Avisos, CAMPO, Linea, PastillaEstado, PRINCIPAL, rangoSoles, SECUNDARIO, Tarjeta } from "./piezas";
import { InternoVista } from "./interno-vista";

type Respuesta = { ok: true; cotizacion: VistaCotizacion } | { ok: false; error: string };

export function DetalleCotizacion({ cotizacion: c, decide, onCambio, onEditar, onDuplicar, onVolver }: {
  cotizacion: VistaCotizacion; decide: boolean; onCambio: (c: VistaCotizacion) => void; onEditar: () => void; onDuplicar: () => void; onVolver: () => void;
}) {
  const { showToast } = useToast();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aceptando, setAceptando] = useState(false);
  const [respuesta, setRespuesta] = useState("");
  const editable = c.estado === "borrador" || c.estado === "por_aprobar";

  async function hacer(que: string, f: () => Promise<Respuesta>, listo: string) {
    setOcupado(que);
    const r = await f().catch((): Respuesta => ({ ok: false, error: "No se pudo. Revisa tu internet y reintenta." }));
    setOcupado(null);
    if (!r.ok) { showToast(r.error, "error"); return; }
    setAceptando(false);
    showToast(listo);
    onCambio(r.cotizacion);
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(c.mensaje!);
      showToast("Mensaje copiado");
    } catch {
      showToast("No pude copiar. Mantén presionado el mensaje para copiarlo.", "error");
    }
  }

  async function descargar(formato: "word" | "pdf") {
    setOcupado(formato);
    try {
      const r = await fetch(`/api/cotizaciones/${c.id}?formato=${formato}`);
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "No se pudo armar el documento.");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = nombreArchivo(c.numero, c.cliente, formato === "pdf" ? "pdf" : "docx");
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo descargar.", "error");
    } finally {
      setOcupado(null);
    }
  }

  const estado = (accion: "enviar" | "rechazar" | "deshacer", listo: string) => hacer(accion, () => cambiarEstadoCotizacion(c.id, c.version, accion), listo);
  return (
    <div className="space-y-4">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-primary"><ArrowLeft className="h-4 w-4" />Cotizaciones</button>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="text-xl font-bold text-gray-900">{c.cliente}</h1><PastillaEstado estado={c.estado} />
        <p className="w-full text-sm text-gray-500">{c.numero} · {c.sedeNombre} · {fechaCorta(c.fechaEvento)}{c.hora ? `, ${c.hora}` : ""} · {c.personas} personas{c.contacto ? ` · ${c.contacto}` : ""}</p>
      </div>

      {c.estado === "por_aprobar" && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Pide {soles(c.precio)} por persona{c.minimo !== null ? `; el mínimo es ${soles(c.minimo)}` : "; falta el costo de un producto"}.</p>
          {c.solicitudNota && <p className="mt-1">«{c.solicitudNota}» — {c.creadoPor}</p>}
          {decide ? (
            <div className="mt-3 space-y-2">
              <input value={respuesta} maxLength={300} onChange={(e) => setRespuesta(e.target.value)} placeholder="Comentario (opcional)" aria-label="Comentario" className={CAMPO} />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!!ocupado} onClick={() => hacer("aprobar", () => resolverAprobacion(c.id, c.version, true, respuesta), "Aprobada")} className={PRINCIPAL}><Check className="h-4 w-4" />Aprobar {soles(c.precio)}</button>
                <button type="button" disabled={!!ocupado} onClick={() => hacer("no", () => resolverAprobacion(c.id, c.version, false, respuesta), "Devuelta sin aprobar")} className={SECUNDARIO}>No aprobar</button>
              </div>
            </div>
          ) : <p className="mt-1">Jahnn la tiene que aprobar antes de enviarla.</p>}
        </section>
      )}
      {c.aprobacion && c.estado !== "por_aprobar" && (
        <p className={`rounded-xl border p-3 text-sm ${c.aprobacion === "aprobada" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-900"}`}>
          {c.aprobacion === "aprobada" ? "Jahnn aprobó este precio." : "Jahnn no aprobó este precio. Cámbialo para poder enviarla."}{c.respuestaNota ? ` «${c.respuestaNota}»` : ""}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="min-w-0 space-y-4">
          {c.mensaje ? (
            <Tarjeta titulo="Mensaje para el cliente">
              <pre className="whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 font-sans text-sm text-gray-800">{c.mensaje}</pre>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <button type="button" onClick={() => void copiar()} className={`${PRINCIPAL} col-span-2`}><ClipboardCopy className="h-4 w-4" />Copiar mensaje</button>
                <button type="button" disabled={!!ocupado} onClick={() => void descargar("word")} className={SECUNDARIO}>{ocupado === "word" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}Word</button>
                <button type="button" disabled={!!ocupado} onClick={() => void descargar("pdf")} className={SECUNDARIO}>{ocupado === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}PDF</button>
              </div>
            </Tarjeta>
          ) : c.estado !== "por_aprobar" && <Tarjeta titulo="Todavía no se puede enviar"><p className="text-sm text-gray-600">{c.noExportable}</p></Tarjeta>}

          <Tarjeta titulo="Seguimiento">
            <div className="flex flex-wrap gap-2">
              {c.estado === "borrador" && c.mensaje && <button type="button" disabled={!!ocupado} onClick={() => estado("enviar", "Marcada como enviada")} className={PRINCIPAL}><Send className="h-4 w-4" />Ya la envié</button>}
              {c.estado === "enviada" && !aceptando && <button type="button" onClick={() => setAceptando(true)} className={PRINCIPAL}><Check className="h-4 w-4" />El cliente aceptó</button>}
              {c.estado === "aceptada" && !aceptando && <button type="button" onClick={() => setAceptando(true)} className={PRINCIPAL}>{c.elecciones ? "Corregir cantidades" : "Escribir cantidades"}</button>}
              {(c.estado === "enviada" || c.estado === "vencida") && <button type="button" disabled={!!ocupado} onClick={() => estado("rechazar", "Marcada como rechazada")} className={SECUNDARIO}><X className="h-4 w-4" />No aceptó</button>}
              {(c.estado === "aceptada" || c.estado === "rechazada") && <button type="button" disabled={!!ocupado} onClick={() => estado("deshacer", "Volvió a enviada")} className={SECUNDARIO}><Undo2 className="h-4 w-4" />Deshacer</button>}
              {editable && <button type="button" onClick={onEditar} className={SECUNDARIO}><Pencil className="h-4 w-4" />Cambiar</button>}
              <button type="button" onClick={onDuplicar} className={SECUNDARIO}><Copy className="h-4 w-4" />Duplicar</button>
            </div>
            <p className="mt-3 text-xs text-gray-500">Emitida el {fechaCorta(c.emitidaEl)}. Válida hasta el {fechaCorta(c.validaHasta)}.{c.estado === "vencida" ? " Duplícala para cotizar con los precios de hoy." : ""}</p>
            {aceptando && <Cantidades c={c} ocupado={!!ocupado} onCancelar={() => setAceptando(false)} onGuardar={(e) => hacer("aceptar", () => aceptarCotizacion(c.id, c.version, e), e ? "Cantidades guardadas" : "Marcada como aceptada")} />}
          </Tarjeta>

          {c.cocina && (
            <Tarjeta titulo="Lista para cocina">
              <ul className="divide-y divide-gray-100">{c.cocina.map((l) => <li key={l.nombre} className="flex items-baseline justify-between gap-3 py-2 text-sm"><span className="text-gray-900">{l.nombre}</span><b className="text-base tabular-nums text-primary">{l.cantidad}</b></li>)}</ul>
            </Tarjeta>
          )}
        </div>

        <div className="space-y-4">
          <Tarjeta titulo="El precio">
            <div className="rounded-xl bg-primary p-4 text-white"><div className="text-xs text-white/75">Precio por persona</div><div className="text-3xl font-bold tabular-nums">{soles(c.precio)}</div><div className="mt-1 text-sm">Total: <b className="tabular-nums">{soles(c.total)}</b> <span className="text-white/75">con IGV incluido ({c.impuesto})</span></div></div>
            <div className="mt-3 divide-y divide-gray-100">
              <Linea k="Precio regular" v={rangoSoles(c.regularMin, c.regularMax)} />
              <Linea k="Precio sugerido" v={soles(c.sugerido)} />
              <Linea k="Precio mínimo" v={c.minimo === null ? "sin calcular" : soles(c.minimo)} />
              <Linea k="Descuento" v={c.descuentoTexto} />
            </div>
            <div className="mt-3"><Avisos avisos={c.avisos} /></div>
          </Tarjeta>
          {c.interno && <InternoVista interno={c.interno} personas={c.personas} />}
        </div>
      </div>
    </div>
  );
}

/** Cuántas personas eligen cada opción. Una parte con una sola opción se llena sola. */
function Cantidades({ c, ocupado, onGuardar, onCancelar }: { c: VistaCotizacion; ocupado: boolean; onGuardar: (e: Elecciones | null) => void; onCancelar: () => void }) {
  const [v, setV] = useState<Record<string, string>[]>(() => c.partes.map((p, i) => Object.fromEntries(p.opciones.map((o) => [o.ref, c.elecciones?.[i]?.[o.ref] ? String(c.elecciones[i][o.ref]) : p.opciones.length === 1 ? String(c.personas) : ""]))));
  const sumas = v.map((x) => Object.values(x).reduce((t, n) => t + (Number(n) || 0), 0));
  const cuadra = sumas.every((s) => s === c.personas);
  return (
    <div className="mt-4 space-y-4 border-t border-gray-200 pt-4">
      <p className="text-sm font-semibold text-gray-900">¿Cuántas personas eligen cada opción?</p>
      {c.partes.map((p, i) => (
        <div key={i}>
          <div className="mb-1 flex justify-between text-xs font-semibold"><span className="text-gray-700">{p.nombre}</span><span className={sumas[i] === c.personas ? "text-emerald-700" : "text-red-700"}>{sumas[i]} de {c.personas}</span></div>
          <div className="space-y-1.5">
            {p.opciones.map((o) => (
              <label key={o.ref} className="flex items-center justify-between gap-3 text-sm text-gray-800"><span className="min-w-0">{o.nombre}</span>
                <input type="number" inputMode="numeric" min={0} max={c.personas} value={v[i][o.ref]} placeholder="0" onChange={(e) => setV((x) => x.map((y, k) => (k === i ? { ...y, [o.ref]: e.target.value } : y)))} className="w-20 shrink-0 rounded-lg border border-gray-300 px-2 py-1.5 text-right text-base sm:text-sm" />
              </label>
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!cuadra || ocupado} onClick={() => onGuardar(v.map((x) => Object.fromEntries(Object.entries(x).map(([r, n]) => [r, Number(n) || 0]).filter(([, n]) => n !== 0))))} className={PRINCIPAL}>Guardar cantidades</button>
        {c.estado === "enviada" && <button type="button" disabled={ocupado} onClick={() => onGuardar(null)} className={SECUNDARIO}>Aceptó; las cantidades después</button>}
        <button type="button" onClick={onCancelar} className={SECUNDARIO}>Cancelar</button>
      </div>
    </div>
  );
}
