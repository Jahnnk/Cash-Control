"use client";

/**
 * Pestaña «Preparación» de una receta (pedido de Jahnn, 29-dic-2026): los pasos, cómo debe quedar el producto, vida
 * útil, almacenamiento y rotulado, y la medida de cocina de cada ingrediente. Sale en el Word de la receta y en el
 * recetario completo. No cambia el costo.
 */

import { Download } from "lucide-react";
import { BotonVistaPrevia } from "@/components/productos/vista-previa-receta";
import type { FichaTecnica } from "@/lib/costos-preparaciones";
import { pasoDe, pasosDeTexto, porConfirmar } from "@/lib/recetario";

export type TextosFicha = { pasos: string } & Record<"caracteristicas" | "recomendaciones" | "vidaUtil" | "almacenamiento" | "rotulado", string>;

export const textosDe = (f: FichaTecnica | null | undefined): TextosFicha => ({
  pasos: (f?.pasos ?? []).join("\n"), caracteristicas: f?.caracteristicas ?? "", recomendaciones: f?.recomendaciones ?? "",
  vidaUtil: f?.vidaUtil ?? "", almacenamiento: f?.almacenamiento ?? "", rotulado: f?.rotulado ?? "",
});

/** Lo escrito → lo que se guarda; null si no hay nada. */
export function fichaDeTextos(x: TextosFicha): FichaTecnica | null {
  const pasos = pasosDeTexto(x.pasos);
  const o = (s: string) => s.trim() || null;
  const f: FichaTecnica = {
    pasos, caracteristicas: o(x.caracteristicas), recomendaciones: o(x.recomendaciones),
    vidaUtil: o(x.vidaUtil), almacenamiento: o(x.almacenamiento), rotulado: o(x.rotulado),
  };
  return pasos.length || f.caracteristicas || f.recomendaciones || f.vidaUtil || f.almacenamiento || f.rotulado ? f : null;
}

export const urlWord = (ref: string) => `/api/recetario?receta=${encodeURIComponent(ref)}`;

/** Los pasos como salen en el Word: título en negrita y texto. */
export function ListaPasos({ pasos }: { pasos: string[] }) {
  return (
    <ol className="space-y-1.5">
      {pasos.map(pasoDe).map((p, k) => (
        <li key={k} className="flex gap-2 text-xs leading-relaxed text-gray-800">
          <span className="font-semibold text-primary">{k + 1}.</span>
          <span>{p.titulo && <strong className="font-semibold text-gray-900">{p.titulo}: </strong>}{p.texto}</span>
        </li>
      ))}
    </ol>
  );
}

type FilaCocina = { id: string; texto: string; cantidad: string; unidad: string; cocina?: string; uso?: string; cdta?: string; prod?: number | null };

export function PestanaPreparacion({ textos, onTextos, filas, onFila, conPan, wordRef, sinGuardar }: {
  textos: TextosFicha;
  onTextos: (t: TextosFicha) => void;
  filas: FilaCocina[];
  onFila: (id: string, cambio: Partial<Pick<FilaCocina, "cocina" | "uso" | "cdta">>) => void;
  conPan: boolean;
  /** Ref de la receta guardada; null = todavía no se guarda. */
  wordRef: string | null;
  sinGuardar: boolean;
}) {
  const pasos = pasosDeTexto(textos.pasos);
  const faltan = porConfirmar(fichaDeTextos(textos));
  const campo = (k: keyof TextosFicha, etiqueta: string, ejemplo: string, rows = 2) => (
    <label className="block">
      <span className="text-[11px] uppercase tracking-wide text-gray-500">{etiqueta}</span>
      <textarea value={textos[k]} onChange={(e) => onTextos({ ...textos, [k]: e.target.value })} rows={rows} placeholder={ejemplo}
        className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
    </label>
  );
  const conCocina = filas.filter((f) => f.texto.trim());
  const nCocina = conCocina.filter((f) => f.cocina?.trim()).length;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500">Sale en el Word de la receta y en el recetario completo. No cambia el costo.</p>
        {wordRef && (
          <span className="flex flex-wrap items-center gap-2">
            {sinGuardar && <span className="text-[11px] text-amber-700">Guarda primero: la vista previa y el Word salen con lo último guardado.</span>}
            <BotonVistaPrevia recetaRef={wordRef} />
            <a href={urlWord(wordRef)} className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-white px-3 py-1.5 text-xs font-medium text-primary hover:bg-emerald-50">
              <Download className="h-3.5 w-3.5" /> Descargar Word
            </a>
          </span>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          {campo("pasos", "Preparación (un paso por línea)", "Mezclar las claras y el azúcar: Colocar en el bowl y calentar a baño maría.\nBatir: A velocidad alta, hasta formar picos firmes.", 12)}
          <p className="mt-1 text-[11px] text-gray-500">Escribe «Título: explicación» y el título sale en negrita. Puedes pegar una lista: los números y las viñetas se quitan solos.</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-gray-50/60 px-4 py-3">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-primary">Así sale en el Word</div>
          {pasos.length > 0 ? <ListaPasos pasos={pasos} /> : <p className="text-xs text-gray-400">Todavía sin pasos.</p>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {campo("caracteristicas", "Características del producto final", "ej. Blanco, brillante y firme.")}
        {campo("recomendaciones", "Recomendaciones (opcional)", "ej. Usar el bowl limpio y seco.")}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {campo("vidaUtil", "Vida útil", "ej. 2 días")}
        {campo("almacenamiento", "Almacenamiento", "ej. Refrigerado, en manga cerrada")}
        {campo("rotulado", "Rotulado", "ej. Nombre, fecha y hora")}
      </div>
      {faltan.length > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">En el Word sale «Por confirmar»: {faltan.join(" · ")}.</p>
      )}

      {conCocina.length > 0 && (
        <details className="group rounded-xl border border-gray-200">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5">
            <span className="text-sm font-medium text-gray-900">Medida de cocina <span className="font-normal text-gray-500">(opcional)</span></span>
            <span className="text-xs text-gray-500">{nCocina > 0 ? `${nCocina} con medida` : "El Word usa los gramos"} <span className="text-primary group-open:hidden">· ver</span></span>
          </summary>
          <div className="space-y-2 border-t border-gray-100 px-4 py-3">
            <p className="text-[11px] text-gray-500">Si aquí escribes «4 líneas» o «c/n», el Word muestra eso en lugar de los gramos.</p>
            {conCocina.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center gap-2 text-xs">
                <span className="min-w-[160px] flex-1 text-gray-800">{f.texto} {f.cantidad && <span className="text-gray-400">{f.cantidad} {f.unidad}</span>}</span>
                <input value={f.cocina ?? ""} onChange={(e) => onFila(f.id, { cocina: e.target.value })} placeholder="ej. 4 líneas, c/n"
                  aria-label={`Medida en cocina de ${f.texto}`} className="w-40 rounded-lg border border-gray-200 px-2 py-1" />
                {!conPan && f.prod ? (
                  <>
                    <input value={f.uso ?? ""} onChange={(e) => onFila(f.id, { uso: e.target.value })} placeholder="Uso: ej. sartén"
                      aria-label={`Uso de ${f.texto} en la hoja de producción`} className="w-32 rounded-lg border border-gray-200 px-2 py-1" />
                    <input type="number" min="0" step="any" value={f.cdta ?? ""} onChange={(e) => onFila(f.id, { cdta: e.target.value })} placeholder="g por cdta"
                      title="Gramos de 1 cucharadita. Si lo llenas, la hoja de producción muestra cucharaditas en vez de gramos."
                      aria-label={`Gramos por cucharadita de ${f.texto}`} className="w-24 rounded-lg border border-gray-200 px-2 py-1" />
                  </>
                ) : null}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
