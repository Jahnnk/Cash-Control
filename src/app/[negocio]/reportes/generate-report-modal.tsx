"use client";

import { useState } from "react";
import { X, Loader2, FileText, Presentation, Table2, Sparkles, Package } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { getReportStory } from "@/app/actions/report-story";

/**
 * EIRS · Modal "Generar Reporte" — el Board Meeting Package con un clic.
 * Un solo cerebro (Story) → renderers tontos: PDF, PowerPoint, Excel o Todos.
 */

type ScopeChoice = "atelier" | "fonavi" | "centro" | "grupo";
type FormatChoice = "pdf" | "pptx" | "xlsx" | "todos";

const FORMATS: { key: FormatChoice; label: string; hint: string; Icon: typeof FileText }[] = [
  { key: "pdf", label: "PDF Ejecutivo", hint: "para leer: el Board Report completo", Icon: FileText },
  { key: "pptx", label: "PowerPoint", hint: "para presentar: ≤10 slides, una pregunta por slide", Icon: Presentation },
  { key: "xlsx", label: "Excel Gerencial", hint: "para analizar: todo el detalle en pestañas", Icon: Table2 },
  { key: "todos", label: "Paquete completo", hint: "los 3 archivos desde el mismo análisis", Icon: Package },
];

const SCOPES: { key: ScopeChoice; label: string; unitId?: number }[] = [
  { key: "atelier", label: "Atelier", unitId: 1 },
  { key: "fonavi", label: "Fonavi", unitId: 2 },
  { key: "centro", label: "Centro", unitId: 3 },
  { key: "grupo", label: "Grupo Yayi's" },
];

/** Últimos 12 meses cerrados (el mes en curso no se reporta: está incompleto). Del más nuevo al más antiguo. */
function closedMonths(): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  const now = new Date();
  for (let i = 1; i <= 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("es-PE", { month: "long", year: "numeric" });
    out.push({ value, label: label.charAt(0).toUpperCase() + label.slice(1) });
  }
  return out;
}

export function GenerateReportModal({
  isAtelier,
  activeUnitId,
  onClose,
  initialScope,
}: {
  isAtelier: boolean;
  activeUnitId: number;
  onClose: () => void;
  /** Arranque del selector (ej. "grupo" cuando se abre desde Grupo Yayi's). */
  initialScope?: ScopeChoice;
}) {
  const { showToast } = useToast();
  const months = closedMonths();
  const [scope, setScope] = useState<ScopeChoice>(
    initialScope ?? (isAtelier ? "atelier" : activeUnitId === 2 ? "fonavi" : "centro"),
  );
  // Periodo (1-dic-2026): desde un mes hasta otro. Si son el mismo, el reporte es de ese mes, como antes.
  const [month, setMonth] = useState(months[0].value);
  const [monthTo, setMonthTo] = useState(months[0].value);
  const nMeses = (() => {
    const [a, b] = [month, monthTo].map((m) => { const [y, mm] = m.split("-").map(Number); return y * 12 + mm; });
    return b - a + 1;
  })();
  const [format, setFormat] = useState<FormatChoice>("pdf");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function download(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    try {
      const chosen = SCOPES.find((s) => s.key === scope)!;
      // 1) Un solo cerebro: el Story se compila UNA vez en el servidor,
      //    aunque se pidan los 3 formatos — coherencia garantizada.
      const story = await getReportStory({
        scope: scope === "grupo" ? "group" : "unit",
        unitId: chosen.unitId,
        month,
        monthTo,
      });
      // 2) Renderers tontos en el cliente (imports dinámicos: las librerías
      //    pesadas solo se cargan si se usan).
      const wants = (f: FormatChoice) => format === f || format === "todos";
      if (wants("pdf")) {
        const { renderPdf } = await import("@/lib/report/renderers/pdf");
        const { blob, filename } = renderPdf(story);
        download(blob, filename);
      }
      if (wants("pptx")) {
        const { renderPptx } = await import("@/lib/report/renderers/pptx");
        const { blob, filename } = await renderPptx(story);
        download(blob, filename);
      }
      if (wants("xlsx")) {
        const { renderXlsx } = await import("@/lib/report/renderers/xlsx");
        const { blob, filename } = await renderXlsx(story);
        download(blob, filename);
      }
      showToast(format === "todos" ? "Paquete completo generado (3 archivos)" : "Reporte generado", "success");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar el reporte");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary-light" />
            Generar Reporte Ejecutivo
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 rounded hover:bg-gray-100" aria-label="Cerrar">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-gray-500">
            Análisis del periodo escrito por el motor de inteligencia: qué ocurrió, por qué,
            riesgos, oportunidades y el plan de acción. Cada cifra es rastreable a tus registros.
          </p>

          {/* Sede */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1.5">Sede</label>
            <div className="grid grid-cols-2 gap-2">
              {SCOPES.filter((s) => isAtelier || s.unitId === activeUnitId).map((s) => (
                <button
                  key={s.key}
                  onClick={() => setScope(s.key)}
                  className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                    scope === s.key
                      ? "bg-primary text-white border-primary"
                      : "bg-white text-gray-700 border-gray-300 hover:border-gray-400"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Periodo: desde un mes hasta otro (solo meses cerrados) */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1.5">Periodo (meses cerrados)</label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[11px] text-gray-500 mb-1">Desde</span>
                <select
                  value={month}
                  onChange={(e) => { setMonth(e.target.value); if (e.target.value > monthTo) setMonthTo(e.target.value); }}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                >
                  {months.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-[11px] text-gray-500 mb-1">Hasta</span>
                <select
                  value={monthTo}
                  onChange={(e) => { setMonthTo(e.target.value); if (e.target.value < month) setMonth(e.target.value); }}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                >
                  {months.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-[11px] text-gray-500 mt-1">
              {nMeses === 1
                ? "Un mes: se compara con el mes anterior y con su promedio de 3 meses."
                : `${nMeses} meses juntos: se comparan con los ${nMeses} meses anteriores (el periodo anterior del mismo largo).`}
            </p>
          </div>

          {/* Formatos del paquete */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1.5">Formato</label>
            <div className="space-y-1.5">
              {FORMATS.map(({ key, label, hint, Icon }) => (
                <button
                  key={key}
                  onClick={() => setFormat(key)}
                  className={`w-full flex items-center gap-2 text-sm rounded-lg px-3 py-2 border text-left transition-colors ${
                    format === key
                      ? "text-gray-900 border-primary/40 bg-primary/5"
                      : "text-gray-600 border-gray-200 bg-white hover:border-gray-300"
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${format === key ? "text-primary" : "text-gray-400"}`} />
                  <span className="font-medium">{label}</span>
                  <span className="text-xs text-gray-400 truncate">{hint}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-2">
          <button onClick={onClose} disabled={generating} className="px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-50">
            Cancelar
          </button>
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary-light rounded-lg disabled:opacity-50 inline-flex items-center gap-2"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
            {generating ? "Generando…" : "Generar Reporte"}
          </button>
        </div>
      </div>
    </div>
  );
}
