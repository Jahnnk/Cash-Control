"use client";

/**
 * «Editar receta» desde la ficha, en cualquier pantalla (pedido de Jahnn, 10-dic-2026: «no duplicar formularios,
 * que jale y abra los ya creados, como Notion»). Abre AHÍ MISMO el mismo editor de Grupo → Recetas y costos,
 * con la misma lista de costos, sin ir a otra página. Atelier: la receta por su ref (la del Excel o REC:<id>).
 * Cafeterías: la receta REC:<id> de «Recetas de las cafeterías».
 */

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { getPreciosVenta, getRecetas, getRecetasCafeteria, type PreciosVenta } from "@/app/actions/recetas";
import { EditorReceta, type Borrador } from "@/app/grupo/recetas/editor-receta";
import { refDeReceta } from "@/lib/recetas";
import type { CostoPreparacion } from "@/lib/costos-preparaciones";

type Abierto = { borrador: Borrador; catalogo: CostoPreparacion[]; archivados: string[]; precios?: PreciosVenta; secciones: string[]; deAtelier?: CostoPreparacion[] };

export function EditorDesdeFicha({ sede, recetaRef, onCerrar, onGuardada, pestana }: {
  /** Abre directo en «Preparación» (29-dic-2026). */
  pestana?: "ingredientes" | "preparacion";
  sede: "atelier" | "cafeterias";
  /** null = receta nueva de cafetería, en blanco (desde «Nuevo producto» de La carta, 10-dic-2026). */
  recetaRef: string | null;
  onCerrar: () => void;
  /** Guardó: la ficha vuelve a leer su costo. */
  onGuardada: () => void;
}) {
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      if (sede === "cafeterias") {
        const r = await getRecetasCafeteria();
        if (!vivo) return;
        if (!r.ok) { setError(r.error); return; }
        const cat = r.catalogo;
        const secciones = [...new Set(cat.carta.map((x) => x.seccion).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "es"));
        if (recetaRef === null) {
          // Igual que «Nueva receta» en Recetas de las cafeterías (?nueva=1).
          setAbierto({
            borrador: { id: null, nombre: "", tipo: "producto", categoria: null, detalle: { rendimiento: 1, merma: 0, ingredientes: [] }, reemplaza: null },
            catalogo: cat.efectivo, archivados: cat.archivados, secciones, deAtelier: r.deAtelier,
          });
          return;
        }
        const rec = cat.recetas.find((x) => refDeReceta(x.id) === recetaRef);
        if (!rec) { setError("No encontré esa receta."); return; }
        // Igual que «Recetas de las cafeterías» → abrirReceta.
        const c = rec.reemplaza ? cat.carta.find((x) => x.ref === rec.reemplaza) : null;
        setAbierto({
          borrador: {
            id: rec.id, nombre: rec.nombre, tipo: rec.tipo, categoria: rec.categoria, detalle: rec.detalle,
            reemplaza: c ? { ref: c.ref, tipo: "producto", nombre: c.nombre, categoria: c.seccion, unidad: "und", costo: c.costoExcel ?? 0 } : null,
          },
          catalogo: cat.efectivo, archivados: cat.archivados,
          precios: c ? { cartaRef: c.ref, ...(c.precio ? { carta: c.precio } : {}) } : undefined,
          secciones, deAtelier: r.deAtelier,
        });
        return;
      }
      const [r, p] = await Promise.all([getRecetas(), getPreciosVenta()]);
      if (!vivo) return;
      if (!r.ok) { setError(r.error); return; }
      const cat = r.catalogo;
      const i = cat.efectivo.find((x) => x.ref === recetaRef);
      if (!i) { setError("No encontré esa receta."); return; }
      const precios = p.ok ? p.precios : {};
      // Igual que Recetas de Atelier → abrir: la del sistema con su id; la del Excel, como receta nueva que la reemplaza.
      const rec = i.origen === "sistema" && i.recetaId !== undefined ? cat.recetas.find((x) => x.id === i.recetaId) ?? null : null;
      const borrador: Borrador = rec
        ? { id: rec.id, nombre: rec.nombre, tipo: rec.tipo, categoria: rec.categoria, detalle: rec.detalle, reemplaza: rec.reemplaza ? cat.excel.find((x) => x.ref === rec.reemplaza) ?? null : null }
        : { id: null, nombre: i.nombre, tipo: i.unidad === "und" ? "producto" : "preparacion", categoria: i.categoria, detalle: i.detalle ?? { rendimiento: null, merma: 0, ingredientes: [] }, reemplaza: i };
      setAbierto({
        borrador, catalogo: cat.efectivo, archivados: cat.archivados, secciones: [],
        precios: { ...(borrador.reemplaza ? precios[borrador.reemplaza.ref] : undefined), ...(borrador.id !== null ? precios[refDeReceta(borrador.id)] : undefined) },
      });
    })().catch(() => { if (vivo) setError("No se pudo abrir la receta."); });
    return () => { vivo = false; };
  }, [sede, recetaRef]);

  if (error || !abierto) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-4" onClick={onCerrar}>
        <div className="rounded-2xl bg-white px-5 py-4 text-sm shadow-xl" onClick={(e) => e.stopPropagation()}>
          {error ? (
            <div className="space-y-3">
              <p className="text-red-700">{error}</p>
              <button type="button" onClick={onCerrar} className="rounded-lg px-3 py-1.5 text-gray-600 hover:bg-gray-50">Cerrar</button>
            </div>
          ) : <p className="flex items-center gap-2 text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Abriendo la receta…</p>}
        </div>
      </div>
    );
  }
  return (
    <EditorReceta
      pestanaInicial={pestana}
      sede={sede}
      borrador={abierto.borrador}
      catalogo={abierto.catalogo}
      archivados={abierto.archivados}
      precios={abierto.precios}
      secciones={abierto.secciones}
      deAtelier={abierto.deAtelier}
      onCerrar={onCerrar}
      onGuardada={onGuardada}
    />
  );
}
