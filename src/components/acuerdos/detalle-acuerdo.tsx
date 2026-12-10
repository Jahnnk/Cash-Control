"use client";

/**
 * Detalle de un acuerdo en un panel lateral (estilo Asana, 19-nov-2026). Todo en un lugar: estado y botones,
 * los campos (se editan ahí mismo si tienes permiso), la actividad y los comentarios.
 * Reglas de permiso: src/lib/acuerdos.ts → puede (el servidor vuelve a revisarlas).
 */

import { useCallback, useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import {
  anularAcuerdo, comentarAcuerdo, crearAcuerdo, editarAcuerdo, getHistorialAcuerdo, getSubtareas, marcarMencionesVistas,
  type Acuerdo, type Evento, type YoSesion,
} from "@/app/actions/acuerdos";
import { armarHilos, RESPUESTAS_VISIBLES, estaAbierto as estaAbiertoEstado, AREA_LABEL, AREAS, PRIORIDAD_LABEL, PRIORIDADES, ESTADO_LABEL, estadoVisible, puede, textoPlazo, type EstadoVisible, type Persona } from "@/lib/acuerdos";
import { Pastilla } from "@/components/productos/ui";
import { Avatar, EstadoCelda, FechaChip, PrioridadIcono, Responsables, diaCorto } from "./ui";
import { useCambiarEstado, yoPara } from "./fila-acuerdo";
import { SelectorApoyos, SelectorPersona } from "./alta-rapida";
import { CajaComentario, TextoComentario } from "./caja-comentario";
import { EstadoRevision } from "./revisar";

const TONO: Record<EstadoVisible, "gris" | "azul" | "ambar" | "verde" | "rojo"> = {
  pendiente: "gris", en_proceso: "ambar", por_confirmar: "azul", cumplido: "verde", vencido: "rojo", anulado: "gris",
};
const cuando = (ts: string) => new Date(ts).toLocaleString("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const VERBO: Record<string, string> = {
  estado: "", devuelto: "lo devolvió", fecha: "cambió la fecha", responsable: "cambió el responsable", apoyos: "cambió el apoyo", subtarea: "agregó la subtarea",
  confirmado: "confirmó el cumplido", prioridad: "cambió la prioridad", plazo: "cambió el plazo", anulado: "lo anuló", editado: "lo editó",
};

const CAMPO = "w-full rounded-lg border border-transparent hover:border-gray-200 focus:border-gray-300 px-2 py-1.5 text-sm bg-transparent disabled:hover:border-transparent";
const BTN_PRIM = "px-3 py-1.5 text-xs font-medium rounded-lg text-white bg-primary hover:bg-primary-light disabled:opacity-50";

export function DetalleAcuerdo({ a, yo, hoy, personas, comoResponsable = false, mencionado = false, onCambio, onCerrar }: {
  a: Acuerdo;
  yo: YoSesion;
  hoy: string;
  /** Sin personas no se edita (el panel del admin solo avanza lo suyo). */
  personas?: Persona[];
  comoResponsable?: boolean;
  /** Llegó por «Te mencionaron»: puede responder aunque la tarea no sea suya. */
  mencionado?: boolean;
  onCambio: () => void;
  onCerrar: () => void;
}) {
  const y = yoPara(yo, a, comoResponsable);
  const puedeComentar = a.estado !== "anulado" && (puede(y, a, "comentar") || mencionado);
  const puedeEditar = !!personas && puede(y, a, "editar");
  const v = estadoVisible(a, hoy);
  const [historial, setHistorial] = useState<Evento[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [que, setQue] = useState(a.que);
  const [detalle, setDetalle] = useState(a.detalle ?? "");
  const [fechaNueva, setFechaNueva] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [pide, setPide] = useState<null | "anular">(null);
  const [texto, setTexto] = useState("");
  // Hilos (10-dic-2026): a qué comentario estoy respondiendo y qué hilos largos abrí.
  const [respondiendo, setRespondiendo] = useState<number | null>(null);
  const [hilosAbiertos, setHilosAbiertos] = useState<number[]>([]);
  // Subtareas (23-nov-2026): un solo nivel; una subtarea no muestra esta sección.
  const [subtareas, setSubtareas] = useState<Acuerdo[] | null>(null);
  const [subQue, setSubQue] = useState("");
  const [subResp, setSubResp] = useState("");
  const [subFecha, setSubFecha] = useState(a.fechaLimite < hoy ? hoy : a.fechaLimite);
  const esMadre = a.padreId == null;
  const cargarSubtareas = useCallback(async () => {
    if (a.padreId != null) return;
    const r = await getSubtareas(a.id);
    setSubtareas(r.ok ? r.subtareas : []);
  }, [a.id, a.padreId]);
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- subtareas al abrir */
    void cargarSubtareas();
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [cargarSubtareas]);

  const cargarHistorial = useCallback(async () => {
    const r = await getHistorialAcuerdo(a.id);
    setHistorial(r.ok ? r.eventos : []);
  }, [a.id]);
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- historial al abrir */
    void cargarHistorial();
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [cargarHistorial]);
  // Abrir la tarea deja vistas mis menciones en ella.
  useEffect(() => { void marcarMencionesVistas(a.id); }, [a.id]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onCerrar]);

  // Cambiar el estado avisa con «Deshacer» (mismo aviso que en las filas).
  const estado = useCambiarEstado(() => { onCambio(); void cargarHistorial(); void cargarSubtareas(); });

  async function correr(f: () => Promise<{ ok: boolean; error?: string }>) {
    setOcupado(true);
    setError(null);
    const r = await f();
    setOcupado(false);
    if (!r.ok) { setError(r.error ?? "No se pudo guardar."); return false; }
    setPide(null);
    setTexto("");
    onCambio();
    void cargarHistorial();
    void cargarSubtareas();
    return true;
  }

  async function agregarSubtarea() {
    if (!subQue.trim()) return;
    if (!subResp) { setError("Elige quién hará la subtarea."); return; }
    const ok = await correr(() => crearAcuerdo({ que: subQue, area: a.area, responsable: subResp, fechaLimite: subFecha, prioridad: a.prioridad, padreId: a.id }));
    if (ok) setSubQue("");
  }

  const editar = (cambio: Partial<{ que: string; detalle: string; area: string; responsable: string; fechaLimite: string; motivoFecha: string; prioridad: string; apoyos: string[] }>) =>
    correr(() => editarAcuerdo(a.id, { que: a.que, detalle: a.detalle ?? "", area: a.area, responsable: a.responsableClave, fechaLimite: a.fechaLimite, prioridad: a.prioridad, ...cambio }));

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-label="Detalle del acuerdo">
      <div className="absolute inset-0 bg-black/20" onClick={onCerrar} />
      <aside className="relative w-full sm:w-[480px] h-full bg-white shadow-2xl flex flex-col">
        {/* Barra superior: estado y lo que se puede hacer ahora */}
        <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-gray-100">
          {/* El estado se cambia aquí mismo, como en Monday: No iniciado, En progreso o Hecho. */}
          <span className="w-[120px] h-8 rounded-md overflow-hidden">
            <EstadoCelda estado={a.estado} puede={puede(y, a, "avanzar")} ocupado={ocupado || estado.ocupado === a.id} onCambiar={(n) => void estado.cambiar(a, n)} />
          </span>
          {v === "vencido" && <Pastilla tono={TONO[v]}>{ESTADO_LABEL[v]}</Pastilla>}
          {ocupado && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
          <button type="button" onClick={onCerrar} className="ml-auto p-1 text-gray-400 hover:text-gray-700" aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <EstadoRevision a={a} puedeRevisar={puede(y, a, "revisar")} onCambio={onCambio} />
          {pide && (
            <div className="flex gap-2">
              <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} className="flex-1 border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm"
                placeholder="¿Por qué se anula?" />
              <button type="button" className={BTN_PRIM} disabled={ocupado} onClick={() => void correr(() => anularAcuerdo(a.id, texto))}>Anular</button>
              <button type="button" className="text-xs text-gray-500" onClick={() => setPide(null)}>Cancelar</button>
            </div>
          )}
          {error && <p className="text-xs text-red-700">{error}</p>}

          {a.padreId != null && (
            <p className="text-xs text-gray-500">Subtarea · parte de: <span className="font-medium text-gray-700">{a.padreQue}</span></p>
          )}

          {/* Título */}
          <textarea value={que} onChange={(e) => setQue(e.target.value)} disabled={!puedeEditar} rows={2}
            onBlur={() => { if (que.trim() && que.trim() !== a.que) void editar({ que }); }}
            className="w-full rounded-lg border border-transparent hover:border-gray-200 focus:border-gray-300 px-2 py-1 -mx-2 text-lg font-semibold leading-snug text-gray-900 bg-transparent resize-none disabled:hover:border-transparent" aria-label="Qué se hará" />

          {/* Campos */}
          <dl className="grid grid-cols-[110px_1fr] items-center gap-y-1 text-sm">
            <dt className="text-gray-500">Responsable</dt>
            <dd className="flex items-center gap-2 min-w-0">
              <Avatar nombre={a.responsableNombre} clave={a.responsableClave} />
              {puedeEditar ? (
                <select value={a.responsableClave} onChange={(e) => void editar({ responsable: e.target.value })} className={CAMPO}>
                  {!personas!.some((p) => p.clave === a.responsableClave) && <option value={a.responsableClave}>{a.responsableNombre}</option>}
                  {personas!.map((p) => <option key={p.clave} value={p.clave}>{p.nombre} · {p.detalle}</option>)}
                </select>
              ) : <span className="px-2 py-1.5 text-gray-900">{a.responsableNombre}</span>}
            </dd>

            {(puedeEditar || a.apoyoClaves.length > 0) && <>
              <dt className="text-gray-500">Apoyo</dt>
              <dd className="min-w-0 py-1">
                {puedeEditar ? (
                  <SelectorApoyos personas={personas!} responsable={a.responsableClave} valor={a.apoyoClaves} nombres={a.apoyoNombres}
                    onChange={(v) => void editar({ apoyos: v })} />
                ) : <span className="px-2 text-gray-900">{a.apoyoNombres.join(", ")}</span>}
              </dd>
            </>}

            <dt className="text-gray-500">Fecha límite</dt>
            <dd className="min-w-0">
              {puedeEditar ? (
                <input type="date" value={fechaNueva ?? a.fechaLimite} min={hoy} onChange={(e) => setFechaNueva(e.target.value === a.fechaLimite ? null : e.target.value)} className={CAMPO} />
              ) : <span className="px-2 py-1.5 inline-block text-gray-900">{diaCorto(a.fechaLimite)}</span>}
              <span className={`ml-2 text-xs ${v === "vencido" ? "text-red-700 font-medium" : "text-gray-500"}`}>
                {(v === "pendiente" || v === "en_proceso" || v === "vencido") && textoPlazo(a.fechaLimite, hoy)}
              </span>
              {a.fechaLimite !== a.fechaLimiteOriginal && <div className="text-[11px] text-gray-400 px-2">Fecha original: {diaCorto(a.fechaLimiteOriginal)}</div>}
            </dd>
            {fechaNueva && (
              <dd className="col-start-2 flex gap-2 py-1">
                <input autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="¿Por qué cambia la fecha?" className="flex-1 border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm" />
                <button type="button" className={BTN_PRIM} disabled={ocupado} onClick={() => void editar({ fechaLimite: fechaNueva, motivoFecha: motivo }).then((ok) => { if (ok) { setFechaNueva(null); setMotivo(""); } })}>Guardar</button>
                <button type="button" className="text-xs text-gray-500" onClick={() => { setFechaNueva(null); setMotivo(""); }}>Cancelar</button>
              </dd>
            )}

            <dt className="text-gray-500">Prioridad</dt>
            <dd className="flex items-center gap-1 min-w-0">
              <PrioridadIcono p={a.prioridad} />
              {puedeEditar ? (
                <select value={a.prioridad} onChange={(e) => void editar({ prioridad: e.target.value })} className={CAMPO}>
                  {PRIORIDADES.map((x) => <option key={x} value={x}>{PRIORIDAD_LABEL[x]}</option>)}
                </select>
              ) : <span className="px-2 py-1.5 text-gray-900">{PRIORIDAD_LABEL[a.prioridad]}</span>}
            </dd>

            <dt className="text-gray-500">Área</dt>
            <dd>
              {puedeEditar ? (
                <select value={a.area} onChange={(e) => void editar({ area: e.target.value })} className={CAMPO}>
                  {AREAS.map((x) => <option key={x} value={x}>{AREA_LABEL[x]}</option>)}
                </select>
              ) : <span className="px-2 py-1.5 inline-block text-gray-900">{AREA_LABEL[a.area]}</span>}
            </dd>

            <dt className="text-gray-500">Origen</dt>
            <dd className="px-2 py-1.5 text-gray-900">{a.reunionTitulo ? `Reunión: ${a.reunionTitulo}` : "Del día a día"}</dd>
          </dl>

          {/* Descripción */}
          <div>
            <div className="text-xs font-medium text-gray-500 mb-1">Descripción</div>
            <textarea value={detalle} onChange={(e) => setDetalle(e.target.value)} disabled={!puedeEditar} rows={3}
              placeholder={puedeEditar ? "Agrega detalles: qué se espera, a quién llamar, dónde está el archivo…" : "Sin descripción."}
              onBlur={() => { if (detalle.trim() !== (a.detalle ?? "")) void editar({ detalle }); }}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm disabled:bg-gray-50 disabled:text-gray-600" />
          </div>

          {/* Subtareas */}
          {esMadre && (puedeEditar || (subtareas?.length ?? 0) > 0) && (
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-gray-500 mb-1.5">
                Subtareas
                {subtareas && subtareas.length > 0 && <span className="text-gray-400">{subtareas.filter((s) => s.estado === "cumplido").length} de {subtareas.length} hechas</span>}
              </div>
              {subtareas && subtareas.length > 0 && (
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
                  {subtareas.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 px-2 py-1.5">
                      <span className="shrink-0 w-[96px] h-7 rounded-md overflow-hidden">
                        <EstadoCelda estado={s.estado} puede={puede(yoPara(yo, s, comoResponsable), s, "avanzar")} ocupado={estado.ocupado === s.id} onCambiar={(n) => void estado.cambiar(s, n)} />
                      </span>
                      <span className={`min-w-0 flex-1 text-sm truncate ${s.estado === "cumplido" ? "text-gray-400 line-through" : "text-gray-900"}`} title={s.que}>{s.que}</span>
                      <FechaChip fecha={s.fechaLimite} hoy={hoy} estado={s.estado} />
                      <Responsables a={s} />
                    </li>
                  ))}
                </ul>
              )}
              {puedeEditar && estaAbiertoEstado(a.estado) && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input value={subQue} onChange={(e) => setSubQue(e.target.value)} placeholder="+ Agregar subtarea" aria-label="Nueva subtarea"
                    onKeyDown={(e) => { if (e.key === "Enter") void agregarSubtarea(); }}
                    className="flex-1 min-w-[160px] border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm" />
                  {subQue.trim() && <>
                    <SelectorPersona personas={personas!} valor={subResp} onChange={setSubResp} className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white" />
                    <input type="date" value={subFecha} min={hoy} max={a.fechaLimite} onChange={(e) => setSubFecha(e.target.value)} aria-label="Fecha límite de la subtarea"
                      className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white min-h-[34px]" />
                    <button type="button" className={BTN_PRIM} disabled={ocupado || !subResp} onClick={() => void agregarSubtarea()}>Agregar</button>
                  </>}
                </div>
              )}
            </div>
          )}

          {/* Actividad */}
          <div>
            <div className="text-xs font-medium text-gray-500 mb-2">Actividad</div>
            <ul className="space-y-2.5">
              <li className="text-xs text-gray-500"><span className="font-medium text-gray-700">{a.creadoPor}</span> lo creó · {cuando(a.creadoEl)}</li>
              {!historial ? <li><Loader2 className="w-4 h-4 animate-spin text-gray-300" /></li> : armarHilos(historial).map((e) => e.tipo === "comentario" ? (
                <li key={e.id}>
                  <Comentario e={e} />
                  {/* Hilo como en Slack: respuestas debajo, con sangría; las largas muestran las 2 últimas. */}
                  {(e.respuestas.length > 0 || respondiendo === e.id) && (
                    <div className="ml-4 mt-1.5 space-y-1.5 border-l-2 border-gray-100 pl-4">
                      {e.respuestas.length > RESPUESTAS_VISIBLES && !hilosAbiertos.includes(e.id) && (
                        <button type="button" onClick={() => setHilosAbiertos((l) => [...l, e.id])} className="text-xs font-medium text-sky-700 hover:underline">
                          Ver las {e.respuestas.length} respuestas
                        </button>
                      )}
                      {(hilosAbiertos.includes(e.id) ? e.respuestas : e.respuestas.slice(-RESPUESTAS_VISIBLES)).map((r) => <Comentario key={r.id} e={r} />)}
                      {respondiendo === e.id && (
                        <CajaComentario respuesta ocupado={ocupado} onCancelar={() => setRespondiendo(null)}
                          onEnviar={async (t) => {
                            const ok = await correr(() => comentarAcuerdo(a.id, t, e.id));
                            if (ok) { setRespondiendo(null); setHilosAbiertos((l) => [...l, e.id]); }
                            return ok;
                          }} />
                      )}
                    </div>
                  )}
                  {puedeComentar && respondiendo !== e.id && (
                    <button type="button" onClick={() => setRespondiendo(e.id)} className="ml-8 mt-1 text-xs font-medium text-gray-500 hover:text-sky-700 hover:underline">
                      {e.respuestas.length > 0 ? "Responder en el hilo" : "Responder"}
                    </button>
                  )}
                </li>
              ) : (
                <li key={e.id} className="text-xs text-gray-500">
                  <span className="font-medium text-gray-700">{e.quien}</span>{VERBO[e.tipo] ? ` ${VERBO[e.tipo]}${e.detalle ? `: ${e.detalle}` : ""}` : e.detalle ? ` · ${e.detalle}` : ""} · {cuando(e.cuando)}
                </li>
              ))}
            </ul>
          </div>

          {puedeEditar && puede(y, a, "anular") && !pide && (
            <button type="button" onClick={() => setPide("anular")} className="text-xs text-red-700 hover:underline">Anular este acuerdo</button>
          )}
        </div>

        {/* Comentar, abajo como en Asana; con @ para mencionar (23-nov-2026) */}
        {puedeComentar && (
          <CajaComentario ocupado={ocupado} onEnviar={(t) => correr(() => comentarAcuerdo(a.id, t))} />
        )}
      </aside>
    </div>
  );
}

/** Un comentario (o una respuesta del hilo): avatar, quién, cuándo y el texto con menciones resaltadas. */
function Comentario({ e }: { e: Evento }) {
  return (
    <div className="flex gap-2">
      <span className="mt-0.5"><Avatar nombre={e.quien} clave={e.quien} /></span>
      <div className="min-w-0 flex-1 rounded-xl bg-gray-50 px-3 py-2">
        <div className="text-[11px] text-gray-500"><span className="font-medium text-gray-800">{e.quien}</span> · {cuando(e.cuando)}</div>
        <div className="text-sm text-gray-800 whitespace-pre-line break-words"><TextoComentario texto={e.detalle ?? ""} /></div>
      </div>
    </div>
  );
}
