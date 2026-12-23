"use client";

/**
 * Crear un insumo sin duplicarlo (pedido de Jahnn, 23-dic-2026): «si ya existe tomate y quiero crear tomates, que el
 * sistema lo reconozca, me diga su precio, y yo decido si es uno nuevo o lo obviamos». Lo usan los cuatro formularios
 * donde se crea un insumo. Los parecidos los busca crearInsumoNuevo (lib/insumos-ficha.ts → insumosParecidos).
 */

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { crearInsumoNuevo, type InsumoOpcion, type InsumoParecido } from "@/app/actions/nueva-receta";

type Entrada = Omit<Parameters<typeof crearInsumoNuevo>[0], "confirmado">;
export type ResultadoCrear =
  | { tipo: "creado"; insumo: InsumoOpcion }
  | { tipo: "usar"; insumo: InsumoParecido }
  | { tipo: "error"; error: string }
  | { tipo: "cancelado" };

const POR: Record<string, string> = { kg: "kg", l: "litro", und: "unidad" };

export function useCrearInsumo({ puedeUsar, textoUsar = "Usar este" }: {
  /** ¿Se puede elegir ese insumo aquí? Sin esto, el aviso solo informa. */
  puedeUsar?: (p: InsumoParecido) => boolean;
  textoUsar?: string;
} = {}) {
  const [pregunta, setPregunta] = useState<{ nombre: string; parecidos: InsumoParecido[]; bloqueado: boolean; responder: (r: "crear" | "no" | InsumoParecido) => void } | null>(null);

  async function crear(input: Entrada): Promise<ResultadoCrear> {
    const r = await crearInsumoNuevo(input);
    if (r.ok) return { tipo: "creado", insumo: r.insumo };
    if (!r.parecidos?.length) return { tipo: "error", error: r.error };
    const parecidos = r.parecidos;
    const resp = await new Promise<"crear" | "no" | InsumoParecido>((responder) => setPregunta({ nombre: input.nombre.trim(), parecidos, bloqueado: !!r.bloqueado, responder }));
    setPregunta(null);
    if (resp === "no") return { tipo: "cancelado" };
    if (resp !== "crear") return { tipo: "usar", insumo: resp };
    const r2 = await crearInsumoNuevo({ ...input, confirmado: true });
    return r2.ok ? { tipo: "creado", insumo: r2.insumo } : { tipo: "error", error: r2.error };
  }

  const aviso = pregunta && (
    <div role="alert" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-900">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {pregunta.parecidos.some((x) => x.igual) ? `«${pregunta.nombre}» ya existe` : `Ya hay insumos parecidos a «${pregunta.nombre}»`}
      </p>
      <ul className="divide-y divide-amber-200/70 rounded-lg border border-amber-200 bg-white">
        {pregunta.parecidos.map((x) => (
          <li key={`${x.origen}|${x.sku}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="text-gray-900">{x.nombre}</span>
              <span className="block text-[11px] text-gray-500">Lista de {x.origen === "Atelier" ? "Atelier" : "las cafeterías"}{x.archivado ? " · archivado" : ""}{x.otroPrecio !== null && ` · en ${x.origen === "Atelier" ? "las cafeterías" : "Atelier"} cuesta S/ ${x.otroPrecio.toFixed(2)}`}</span>
            </span>
            <span className="flex items-center gap-3">
              <span className="whitespace-nowrap tabular-nums font-medium text-gray-900">S/ {x.precio.toFixed(2)} <span className="text-[11px] font-normal text-gray-500">por {POR[x.unidad] ?? x.unidad}</span></span>
              {!x.archivado && puedeUsar?.(x) && (
                <button type="button" onClick={() => pregunta.responder(x)} className="rounded-lg bg-primary px-2.5 py-1 text-xs font-medium text-white hover:bg-primary-light">{textoUsar}</button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => pregunta.responder("no")} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700">No crear</button>
        {pregunta.bloqueado
          ? <span className="self-center text-[11px] text-amber-900">Ya está en esta lista con el mismo nombre: no se puede repetir.{pregunta.parecidos.some((x) => x.archivado) ? " Si está archivado, desarchívalo en Insumos y packaging." : ""}</span>
          : <button type="button" onClick={() => pregunta.responder("crear")} className="rounded-lg px-3 py-1.5 text-xs font-medium text-amber-900 underline decoration-dotted">Es otro insumo: crear «{pregunta.nombre}»</button>}
      </div>
    </div>
  );
  /** Al cerrar el formulario: también se cierra la pregunta. */
  const cerrar = () => pregunta?.responder("no");
  return { crear, aviso, cerrar };
}
