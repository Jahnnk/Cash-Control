"use client";

/**
 * Revisión de lo entregado (pedido de Jahnn, 5-dic-2026: «cuando alguien da como terminada alguna tarea, yo
 * debería verificar que en realidad se cumplió»). Cuando el responsable marca Hecho, la tarea queda «Por
 * revisar». La dirección la aprueba (pasa a Hecho) o la devuelve con un motivo (vuelve a En progreso y el
 * responsable la ve «Devuelta» en su panel).
 */

import { useState } from "react";
import { Check, ChevronDown, CornerUpLeft } from "lucide-react";
import { revisarAcuerdo, type Acuerdo } from "@/app/actions/acuerdos";
import { MAX_MOTIVO } from "@/lib/acuerdos";
import { useToast } from "@/components/toast-provider";
import { AreaTag, diaCorto } from "./ui";

/** Día en que el responsable la entregó (hora de Lima). */
const entregadaEl = (a: Acuerdo) => (a.marcadoCumplidoEl
  ? diaCorto(new Date(a.marcadoCumplidoEl).toLocaleDateString("en-CA", { timeZone: "America/Lima" }))
  : null);

/** Aprobar / Devolver (con motivo). Se usa en la lista «Por revisar» y en el detalle de la tarea. */
export function BotonesRevision({ a, onCambio }: { a: Acuerdo; onCambio: () => void }) {
  const { showToast } = useToast();
  const [ocupado, setOcupado] = useState(false);
  const [devolviendo, setDevolviendo] = useState(false);
  const [motivo, setMotivo] = useState("");

  async function decidir(decision: "aprobar" | "devolver") {
    setOcupado(true);
    const r = await revisarAcuerdo(a.id, decision, motivo);
    setOcupado(false);
    if (!r.ok) { showToast(r.error, "error"); return; }
    showToast(decision === "aprobar" ? "Aprobada: la tarea quedó Hecha" : `Devuelta a ${a.responsableNombre}`, "success");
    setDevolviendo(false);
    setMotivo("");
    onCambio();
  }

  if (devolviendo) {
    return (
      <div className="flex flex-wrap items-center gap-2 w-full" onClick={(e) => e.stopPropagation()}>
        <input autoFocus value={motivo} maxLength={MAX_MOTIVO} onChange={(e) => setMotivo(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void decidir("devolver"); }}
          placeholder="¿Qué falta para darla por cumplida?" aria-label="Motivo de la devolución"
          className="flex-1 min-w-[200px] border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm" />
        <button type="button" disabled={ocupado || motivo.trim().length < 3} onClick={() => void decidir("devolver")}
          className="px-3 py-1.5 text-xs font-medium rounded-lg text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-40">Devolver</button>
        <button type="button" onClick={() => setDevolviendo(false)} className="text-xs text-gray-500">Cancelar</button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
      <button type="button" disabled={ocupado} onClick={() => void decidir("aprobar")}
        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg text-white bg-primary hover:bg-primary-light disabled:opacity-50">
        <Check className="w-3.5 h-3.5" />Aprobar
      </button>
      <button type="button" disabled={ocupado} onClick={() => setDevolviendo(true)}
        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg text-violet-700 border border-violet-200 hover:bg-violet-50 disabled:opacity-50">
        <CornerUpLeft className="w-3.5 h-3.5" />Devolver
      </button>
    </div>
  );
}

/** Lo que dice el detalle de una tarea entregada o devuelta. */
export function EstadoRevision({ a, puedeRevisar, onCambio }: { a: Acuerdo; puedeRevisar: boolean; onCambio: () => void }) {
  if (a.estado === "por_confirmar") {
    const dia = entregadaEl(a);
    return (
      <div className="rounded-xl border border-violet-200 bg-violet-50/60 px-3 py-2.5 space-y-2">
        <p className="text-sm text-violet-900">
          <span className="font-semibold">{a.responsableNombre}</span> la entregó{dia ? ` el ${dia}` : ""}{a.tarde ? " (tarde)" : ""}.
          {puedeRevisar ? " ¿Se cumplió?" : " Falta que la dirección la revise."}
        </p>
        {puedeRevisar && <BotonesRevision a={a} onCambio={onCambio} />}
      </div>
    );
  }
  if (a.devuelto && a.motivoDevuelto) {
    return (
      <div className="rounded-xl border border-violet-200 bg-violet-50/60 px-3 py-2.5 text-sm text-violet-900">
        <span className="font-semibold">Devuelta por la dirección:</span> {a.motivoDevuelto}
      </div>
    );
  }
  return null;
}

/** Para la dirección: las tareas entregadas que esperan su visto bueno. Plegada, con el resumen a la vista. */
export function PorRevisar({ items, abrir = false, onAbrir, onCambio }: {
  items: Acuerdo[]; abrir?: boolean; onAbrir: (id: number) => void; onCambio: () => void;
}) {
  if (items.length === 0) return null;
  const lista = [...items].sort((x, y) => (x.marcadoCumplidoEl ?? "").localeCompare(y.marcadoCumplidoEl ?? ""));
  return (
    <details open={abrir} className="group bg-white rounded-2xl border border-violet-200 px-4 py-3 sm:px-5">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm [&::-webkit-details-marker]:hidden">
        <span className="w-2 h-2 rounded-full bg-violet-500" aria-hidden />
        <span className="font-semibold text-gray-900 whitespace-nowrap">Por revisar</span>
        <span className="text-gray-600">
          {items.length === 1 ? "1 tarea entregada espera tu visto bueno" : `${items.length} tareas entregadas esperan tu visto bueno`}
        </span>
        <ChevronDown className="ml-auto w-4 h-4 text-gray-400 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="mt-2 divide-y divide-gray-100">
        {lista.map((a) => (
          <li key={a.id} onClick={() => onAbrir(a.id)} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 cursor-pointer">
            <div className="min-w-0 flex-1 basis-full sm:basis-auto">
              <p className="text-sm text-gray-900 break-words">{a.que}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                <AreaTag area={a.area} />
                <span>{a.responsableNombre}</span>
                {entregadaEl(a) && <span>· entregó el {entregadaEl(a)}</span>}
                {a.tarde && <span className="text-red-700 font-medium">· tarde</span>}
              </p>
            </div>
            <BotonesRevision a={a} onCambio={onCambio} />
          </li>
        ))}
      </ul>
    </details>
  );
}
