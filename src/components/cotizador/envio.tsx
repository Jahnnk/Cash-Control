"use client";

/** Lo que se le manda al cliente (mensaje, Word y PDF) y la tarjeta de aprobación: iguales en los dos cotizadores. */

import { useState } from "react";
import { Check, ClipboardCopy, FileDown, FileText, Loader2 } from "lucide-react";
import { nombreArchivo } from "@/lib/cotizador/reglas";
import { useToast } from "@/components/toast-provider";
import { CAMPO, PRINCIPAL, SECUNDARIO, Tarjeta } from "./piezas";

export function EnvioCliente({ mensaje, enlace, numero, cliente, children }: {
  mensaje: string;
  /** La dirección del documento, sin el formato. */
  enlace: string;
  numero: string; cliente: string;
  /** Opciones que cambian el mensaje, arriba. */
  children?: React.ReactNode;
}) {
  const { showToast } = useToast();
  const [bajando, setBajando] = useState<"word" | "pdf" | null>(null);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(mensaje);
      showToast("Mensaje copiado");
    } catch {
      showToast("No pude copiar. Mantén presionado el mensaje para copiarlo.", "error");
    }
  }

  async function descargar(formato: "word" | "pdf") {
    setBajando(formato);
    try {
      const r = await fetch(`${enlace}${enlace.includes("?") ? "&" : "?"}formato=${formato}`);
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "No se pudo armar el documento.");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = nombreArchivo(numero, cliente, formato === "pdf" ? "pdf" : "docx");
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo descargar.", "error");
    } finally {
      setBajando(null);
    }
  }

  return (
    <Tarjeta titulo="Mensaje para el cliente">
      {children}
      <pre className="whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 font-sans text-sm text-gray-800">{mensaje}</pre>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button type="button" onClick={() => void copiar()} className={`${PRINCIPAL} col-span-2`}><ClipboardCopy className="h-4 w-4" />Copiar mensaje</button>
        <button type="button" disabled={!!bajando} onClick={() => void descargar("word")} className={SECUNDARIO}>{bajando === "word" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}Word</button>
        <button type="button" disabled={!!bajando} onClick={() => void descargar("pdf")} className={SECUNDARIO}>{bajando === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}PDF</button>
      </div>
    </Tarjeta>
  );
}

export function Aprobacion({ pide, nota, autor, decide, ocupado, boton, onResolver }: {
  pide: string; nota: string | null; autor: string; decide: boolean; ocupado: boolean; boton: string;
  onResolver: (aprobar: boolean, respuesta: string) => void;
}) {
  const [respuesta, setRespuesta] = useState("");
  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">{pide}</p>
      {nota && <p className="mt-1">«{nota}» — {autor}</p>}
      {decide ? (
        <div className="mt-3 space-y-2">
          <input value={respuesta} maxLength={300} onChange={(e) => setRespuesta(e.target.value)} placeholder="Comentario (opcional)" aria-label="Comentario" className={CAMPO} />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={ocupado} onClick={() => onResolver(true, respuesta)} className={PRINCIPAL}><Check className="h-4 w-4" />{boton}</button>
            <button type="button" disabled={ocupado} onClick={() => onResolver(false, respuesta)} className={SECUNDARIO}>No aprobar</button>
          </div>
        </div>
      ) : <p className="mt-1">Jahnn la tiene que aprobar antes de enviarla.</p>}
    </section>
  );
}

export const RespuestaJahnn = ({ aprobacion, nota }: { aprobacion: "aprobada" | "no_aprobada"; nota: string | null }) => (
  <p className={`rounded-xl border p-3 text-sm ${aprobacion === "aprobada" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-900"}`}>
    {aprobacion === "aprobada" ? "Jahnn aprobó este precio." : "Jahnn no aprobó este precio. Cámbialo para poder enviarla."}{nota ? ` «${nota}»` : ""}
  </p>
);
