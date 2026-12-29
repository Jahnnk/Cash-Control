"use client";

/**
 * «Vista previa» de una receta (pedido de Jahnn, 29-dic-2026): la misma tarjeta del Word en pantalla, limpia y
 * completa, para tomarle una captura y mandarla por WhatsApp. Los botones quedan fuera de la tarjeta.
 */

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, Loader2, X } from "lucide-react";
import { getTarjetaReceta } from "@/app/actions/recetario";
import type { Tarjeta } from "@/lib/recetario";

export function BotonVistaPrevia({ recetaRef }: { recetaRef: string }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAbierta(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-white px-3 py-1.5 text-xs font-medium text-primary hover:bg-emerald-50">
        <Eye className="h-3.5 w-3.5" /> Vista previa
      </button>
      {abierta && createPortal(<VistaPrevia recetaRef={recetaRef} onCerrar={() => setAbierta(false)} />, document.body)}
    </>
  );
}

function VistaPrevia({ recetaRef, onCerrar }: { recetaRef: string; onCerrar: () => void }) {
  const [tarjeta, setTarjeta] = useState<Tarjeta | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    getTarjetaReceta(recetaRef)
      .then((r) => { if (!vivo) return; if (r.ok) setTarjeta(r.tarjeta); else setError(r.error); })
      .catch(() => { if (vivo) setError("No se pudo abrir la vista previa."); });
    return () => { vivo = false; };
  }, [recetaRef]);

  return (
    // Ancho de la pantalla (no de la página): en el celular la tarjeta sale entera en la captura.
    <div className="fixed left-0 top-0 z-[70] h-dvh w-screen overflow-y-auto bg-white p-3 sm:p-6" role="dialog" aria-label="Vista previa de la receta">
      <div className="mx-auto max-w-3xl">
        <div className="mb-3 flex justify-end">
          <button type="button" onClick={onCerrar} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100">
            <X className="h-4 w-4" /> Cerrar vista previa
          </button>
        </div>
        {error ? <p className="text-sm text-red-700">{error}</p>
          : !tarjeta ? <p className="flex items-center justify-center gap-2 py-20 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Armando la receta…</p>
          : <TarjetaReceta x={tarjeta} />}
      </div>
    </div>
  );
}

const TITULO = "text-[11px] font-bold uppercase tracking-wide text-[#3F8A63]";

/** Mismos colores y orden que lib/recetario-word.ts. */
function TarjetaReceta({ x }: { x: Tarjeta }) {
  const usos = x.usadoEn.length > 8 ? `${x.usadoEn.slice(0, 8).join(", ")} y ${x.usadoEn.length - 8} más` : x.usadoEn.join(", ");
  const pie: [string, string | null][][] = [
    [["Total de insumos", x.total], ["Rinde", x.rinde], ["Usado en", usos || null]],
    [["Empaque", x.empaque.join(", ") || null]],
    [["Vida útil", x.vidaUtil], ["Almacenamiento", x.almacenamiento], ["Rotulado", x.rotulado]],
  ];
  return (
    <article className="overflow-hidden rounded-xl border border-[#CFE0D6] bg-white text-[#2B2B2B]">
      <header className="bg-[#3F8A63] px-5 py-3">
        <div className="text-[11px] font-bold tracking-wide text-[#D9EDE1]">{x.codigo ?? (x.clase === "base" ? "BASE" : "PRODUCTO")}</div>
        <h2 className="text-xl font-bold text-white">{x.nombre}</h2>
      </header>
      <div className="grid gap-5 px-5 py-4 sm:grid-cols-[2fr_3fr]">
        <table className="w-full self-start text-sm">
          <thead><tr className={TITULO}><th className="px-2 py-1 text-left">Ingrediente</th><th className="px-2 py-1 text-right">Cant.</th><th className="px-2 py-1 text-left">Und</th></tr></thead>
          <tbody>
            {x.lineas.map((l, k) => (
              <tr key={k} className={k % 2 === 0 ? "bg-[#FAF6EC]" : ""}>
                <td className="px-2 py-1.5">{l.nombre}</td>
                <td className={`px-2 py-1.5 font-bold text-[#3F8A63] ${l.unidad ? "text-right tabular-nums" : "text-center"}`} colSpan={l.unidad ? 1 : 2}>{l.cantidad}</td>
                {l.unidad && <td className="px-2 py-1.5 text-gray-500">{l.unidad}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-4 text-sm leading-relaxed">
          <div>
            <h3 className={`${TITULO} mb-1.5`}>Preparación</h3>
            {x.pasos.length === 0 ? <p className="text-gray-400">Sin escribir.</p> : (
              <ol className="space-y-1.5">
                {x.pasos.map((p, k) => (
                  <li key={k} className="flex gap-2">
                    <span className="font-bold text-[#3F8A63]">{k + 1}.</span>
                    <span>{p.titulo && <strong>{p.titulo}: </strong>}{p.texto}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          {([["Características del producto final", x.caracteristicas], ["Recomendaciones", x.recomendaciones]] as const).map(([t, v]) => v && (
            <div key={t}><h3 className={`${TITULO} mb-1`}>{t}</h3><p className="whitespace-pre-line">{v}</p></div>
          ))}
        </div>
      </div>
      <footer className="text-[13px]">
        {pie.map((fila) => fila.filter(([, v]) => v)).filter((fila) => fila.length > 0).map((fila, k) => (
          <p key={k} className="flex flex-wrap gap-x-5 gap-y-1 bg-[#E4F0E8] px-5 py-2">
            {fila.map(([t, v]) => <span key={t}><strong className="mr-1.5 text-[11px] uppercase tracking-wide text-[#1F5A3F]">{t}</strong>{v}</span>)}
          </p>
        ))}
        {x.porConfirmar.length > 0 && (
          <p className="bg-[#FBF0D4] px-5 py-2 text-[#8A6414]">
            <strong className="mr-1.5 text-[11px] uppercase tracking-wide">Por confirmar</strong><span className="inline-block first-letter:uppercase">{x.porConfirmar.join(" · ")}</span>
          </p>
        )}
      </footer>
    </article>
  );
}
