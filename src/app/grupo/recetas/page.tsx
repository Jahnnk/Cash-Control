import { BookOpen } from "lucide-react";
import { BotonExcelCarta } from "./boton-excel-carta";
import { ProduccionVsExcel } from "./produccion-vs-excel";
import { NuevaReceta } from "./nueva-receta";
import { SelectorRecetas } from "./selector-recetas";

/**
 * Grupo → Recetas y costos (solo dirección: el middleware bloquea /grupo a
 * las sesiones con alcance y cada action re-verifica). El Excel maestro
 * de pricing se sube ahora en Productos → Cargas; acá solo están las recetas, que
 * se pueden crear o modificar sin volver a subir el Excel.
 */
export default function RecetasPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
        <h1 className="text-2xl font-bold text-gray-900">Recetas y costos</h1>
        <p className="text-sm text-gray-500 mt-1">
          Las recetas de Atelier y de las cafeterías. Lo que cambias aquí vale en todo el sistema. La carta (precios, secciones, productos nuevos) vive en Grupo → La carta.
        </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Todas las recetas de Atelier y las cafeterías en un solo Word (29-dic-2026). */}
          <a href="/api/recetario?completo=1" className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-primary bg-white border border-primary/40 hover:bg-emerald-50 rounded-xl whitespace-nowrap">
            <BookOpen className="w-4 h-4" /> Recetario completo
          </a>
          <BotonExcelCarta />
          <NuevaReceta />
        </div>
      </div>
      {/* Insumos y packaging tiene su propia pantalla (Grupo → Insumos): ya no se enlaza aquí (26-nov-2026). */}
      <SelectorRecetas />
      <ProduccionVsExcel />
    </div>
  );
}
