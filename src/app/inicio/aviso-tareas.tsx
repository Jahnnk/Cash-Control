import Link from "next/link";
import { AlertTriangle, ChevronRight, ClipboardList, MessageCircle } from "lucide-react";
import type { PendientesInicio } from "@/lib/acuerdos-inicio";
import { diaCorto } from "@/components/acuerdos/ui";

/**
 * Aviso de tareas pendientes en la puerta (9-dic-2026): lo ve cada persona al entrar, aunque después se vaya a
 * Control de Caja, Envíos o Planilla. Solo si tiene tareas abiertas o comentarios nuevos; rojo si alguna venció.
 */
export function AvisoTareas({ p, href }: { p: PendientesInicio; href: string }) {
  if (p.total === 0 && p.comentarios === 0) return null;
  const urgente = p.vencidas > 0;
  const titulo = urgente
    ? `Tienes ${p.vencidas === 1 ? "1 tarea vencida" : `${p.vencidas} tareas vencidas`}${p.total > p.vencidas ? ` y ${p.total - p.vencidas} más por hacer` : ""}`
    : p.total > 0
      ? `Tienes ${p.total === 1 ? "1 tarea por hacer" : `${p.total} tareas por hacer`}`
      : textoComentarios(p.comentarios);
  return (
    <section aria-label="Tus tareas"
      className={`mt-6 rounded-2xl border p-4 sm:p-5 ${urgente ? "border-red-200 bg-red-50" : "border-primary-light/30 bg-primary-50"}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${urgente ? "bg-red-100 text-red-600" : "bg-white text-primary-light"}`}>
          {urgente ? <AlertTriangle className="h-5 w-5" aria-hidden /> : p.total > 0 ? <ClipboardList className="h-5 w-5" aria-hidden /> : <MessageCircle className="h-5 w-5" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={`text-base font-bold ${urgente ? "text-red-800" : "text-gray-900"}`}>{titulo}</p>
          <ul className="mt-2 space-y-1">
            {p.primeras.map((t) => (
              <li key={t.id} className="flex items-baseline gap-2 text-sm">
                <span className={`shrink-0 text-xs font-semibold ${t.vencida ? "text-red-700" : "text-gray-500"}`}>
                  {t.vencida ? `venció ${diaCorto(t.fechaLimite)}` : diaCorto(t.fechaLimite)}
                </span>
                <span className="min-w-0 truncate text-gray-800">{t.que}</span>
              </li>
            ))}
          </ul>
          {p.total > p.primeras.length && <p className="mt-1 text-xs text-gray-500">Y {p.total - p.primeras.length} más.</p>}
          {p.total > 0 && p.comentarios > 0 && (
            <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-sky-800">
              <MessageCircle className="h-4 w-4" aria-hidden />{textoComentarios(p.comentarios)}
            </p>
          )}
        </div>
      </div>
      <Link href={`${href}${href.includes("?") ? "&" : "?"}ver=${p.total > 0 ? "tareas-del-dia" : "comentarios-nuevos"}`}
        className={`mt-3 inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-white ${urgente ? "bg-red-600 hover:bg-red-700" : "bg-primary hover:bg-primary-dark"}`}>
        {p.total > 0 ? "Ver mis tareas" : "Ver los comentarios"}<ChevronRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  );
}

/** «Tienes comentarios nuevos en 1 tarea» / «… en 3 tareas». */
function textoComentarios(n: number): string {
  return `Tienes comentarios nuevos en ${n === 1 ? "1 tarea" : `${n} tareas`}`;
}
