"use client";

/**
 * Plan del mes · palancas (7-dic-2026, Sistema de Dirección). Pedido de Jahnn: «si al mes siguiente quiero +3% de
 * rentabilidad, necesitaría S/ … en ventas y reducir S/ … mis costos variables o fijos».
 *   1. Eliges sede y mes. La meta de EBITDA sale de la escalera de Objetivos mensuales (sin meta, eliges los puntos a mano).
 *   2. Tres caminos de una sola palanca, en soles.
 *   3. La mezcla: tres perillas y el resultado.
 *   4. «Fijar este plan» (fase 2): guarda la foto (plan_mes), el presupuesto en borrador y, si se pide, la meta de venta.
 *   5. Planes fijados contra lo que pasó al cerrar cada mes.
 * Motor: lib/plan-del-mes.ts.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Lock, LockOpen, Minus, Plus } from "lucide-react";
import { setCandado } from "@/app/actions/palancas";
import { admiteCandado, pisoOtrosFijos } from "@/lib/candados";
import { useToast } from "@/components/toast-provider";
import { SeccionDesplegable } from "@/components/productos/ui";
import { fijarPlanDelMes, getPlanDelMes, type DatosPlan, type FilaHistorial, type SedePlan } from "@/app/actions/plan-del-mes";
import {
  planContraReal, planDelMes, repartir, resultadoMezcla, SIN_MEZCLA,
  type CaminoPlan, type Mezcla, type PlanDelMes, type PlanFijado, type ResultadoMezcla,
} from "@/lib/plan-del-mes";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
const rango = (meses: string[]) => meses.length === 0 ? "" : `${MESES_CORTOS[Number(meses[0].slice(5, 7)) - 1]}–${MESES_CORTOS[Number(meses.at(-1)!.slice(5, 7)) - 1]}`;
const soles = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
const pct = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
const PASO_PUNTOS = 0.5;

type Partida = "meta" | "promedio";

export function PlanDelMesPalancas({ onFijado }: { onFijado?: () => void }) {
  const [datos, setDatos] = useState<DatosPlan | null | "error">(null);
  const cargar = useCallback(() => {
    getPlanDelMes().then((r) => setDatos(r.ok ? r.data : "error")).catch(() => setDatos("error"));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const resumen = datos && datos !== "error" && (
    <p className="text-xs text-gray-600 tabular-nums">
      EBITDA hoy: {datos.sedes.filter((s) => s.hoy).map((s, i) => (
        <span key={s.businessId}>{i > 0 && " · "}{s.sede} <b className="text-gray-900">{pct(planDelMes(s.hoy!, s.hoy!.ventas, 0).hoyPct)}</b></span>
      ))}
    </p>
  );

  return (
    <SeccionDesplegable
      titulo="Palancas · ¿cómo llego a la meta del mes?"
      subtitulo="Para llegar a la meta de EBITDA del mes: ¿cuánto tengo que vender de más, o cuánto bajar los costos variables o fijos?"
      resumen={resumen}
    >
      <div className="px-4 pb-4 sm:px-6 sm:pb-6">
        {datos === null && <div className="h-48 rounded-xl bg-gray-50 motion-safe:animate-pulse" aria-label="Cargando el plan" />}
        {datos === "error" && <p className="text-sm text-red-600">No se pudo armar el plan del mes.</p>}
        {datos && datos !== "error" && <Planificador datos={datos} onFijado={() => { cargar(); onFijado?.(); }} />}
      </div>
    </SeccionDesplegable>
  );
}

function Planificador({ datos, onFijado }: { datos: DatosPlan; onFijado: () => void }) {
  const [sedeId, setSedeId] = useState(datos.sedes[0]?.businessId ?? 2);
  // Por defecto, el mes siguiente («si al mes siguiente quiero…»).
  const [mes, setMes] = useState(datos.meses[1] ?? datos.meses[0]);
  const [puntos, setPuntos] = useState(3);
  const [partidaElegida, setPartida] = useState<Partida>("meta");
  const [mezcla, setMezcla] = useState<Mezcla>(SIN_MEZCLA);
  // Candados por sede: parten de lo guardado y se cambian aquí (antes, en las palancas del Dashboard).
  const [candados, setCandados] = useState<Record<number, string[]>>(() => Object.fromEntries(datos.sedes.map((s) => [s.businessId, s.candados])));
  const { showToast } = useToast();

  const sede = datos.sedes.find((s) => s.businessId === sedeId) ?? datos.sedes[0];
  const lista = useMemo(() => candados[sede?.businessId ?? 0] ?? [], [candados, sede]);
  const meta = sede?.metas[mes] ?? null;
  const partida: Partida = meta === null ? "promedio" : partidaElegida;
  // La meta de EBITDA del mes (Objetivos mensuales) manda: los puntos son los que faltan desde el EBITDA de hoy.
  // Sin meta guardada para ese mes, se eligen los puntos a mano como antes.
  const metaEbitda = sede?.metasEbitda?.[mes] ?? null;
  const hoyPct = sede?.hoy ? planDelMes(sede.hoy, sede.hoy.ventas, 0).hoyPct : null;
  const puntosUsados = metaEbitda !== null && hoyPct !== null ? Math.round((metaEbitda - hoyPct) * 10) / 10 : puntos;
  const plan = useMemo(() => {
    if (!sede?.hoy) return null;
    const piso = { planilla: lista.includes("PLANILLA") ? sede.hoy.planilla : 0, otros: pisoOtrosFijos(lista, sede.promedio) };
    return planDelMes(sede.hoy, partida === "meta" && meta !== null ? meta : sede.hoy.ventas, puntosUsados, piso);
  }, [sede, partida, meta, puntosUsados, lista]);

  async function cambiarCandado(categoria: string) {
    if (!sede) return;
    const id = sede.businessId, antes = lista, bloquear = !antes.includes(categoria);
    setCandados((c) => ({ ...c, [id]: bloquear ? [...antes, categoria].sort() : antes.filter((x) => x !== categoria) }));
    setMezcla(SIN_MEZCLA);
    const r = await setCandado(id, categoria, bloquear);
    if (!r.ok) { setCandados((c) => ({ ...c, [id]: antes })); showToast(r.error, "error"); }
  }

  // Al cambiar lo que se planea, la mezcla vuelve a cero.
  const cambiar = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setMezcla(SIN_MEZCLA); };

  if (!sede) return null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <p className="text-[11px] font-medium text-gray-500 mb-1">Sede</p>
          <div className="inline-flex rounded-xl bg-gray-100 p-1 gap-1">
            {datos.sedes.map((s) => (
              <button key={s.businessId} type="button" onClick={() => cambiar(setSedeId)(s.businessId)} aria-pressed={s.businessId === sedeId}
                className={`px-3 py-1.5 text-sm font-medium rounded-lg ${s.businessId === sedeId ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}>
                {s.sede}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="block text-[11px] font-medium text-gray-500 mb-1">Mes</span>
          <select value={mes} onChange={(e) => cambiar(setMes)(e.target.value)} className="rounded-lg border border-gray-300 px-2.5 py-2 text-sm bg-white">
            {datos.meses.map((m) => (
              <option key={m} value={m}>{nombreMes(m)}{m === datos.mesActual ? " (en curso)" : ""}</option>
            ))}
          </select>
        </label>
        {metaEbitda !== null ? (
          <div>
            <p className="text-[11px] font-medium text-gray-500 mb-1">Meta de EBITDA del mes</p>
            <p className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm font-semibold text-primary tabular-nums">
              {pct(metaEbitda)} <span className="text-[11px] font-normal text-gray-500">de la escalera · {puntosUsados >= 0 ? "+" : "−"}{Math.abs(puntosUsados).toFixed(1)} puntos sobre hoy</span>
            </p>
          </div>
        ) : (
        <div>
          <p className="text-[11px] font-medium text-gray-500 mb-1">Subir el EBITDA</p>
          <div className="inline-flex items-center rounded-lg border border-gray-300 bg-white">
            <button type="button" aria-label="Menos puntos" onClick={() => cambiar(setPuntos)(Math.max(0, puntos - PASO_PUNTOS))} className="p-2 text-gray-600 hover:bg-gray-50 rounded-l-lg"><Minus className="w-4 h-4" /></button>
            <span className="px-2 text-sm font-semibold text-gray-900 tabular-nums min-w-20 text-center">+{puntos.toFixed(1)} puntos</span>
            <button type="button" aria-label="Más puntos" onClick={() => cambiar(setPuntos)(Math.min(30, puntos + PASO_PUNTOS))} className="p-2 text-gray-600 hover:bg-gray-50 rounded-r-lg"><Plus className="w-4 h-4" /></button>
          </div>
        </div>
        )}
        {meta !== null && sede.hoy && (
          <div>
            <p className="text-[11px] font-medium text-gray-500 mb-1">Venta de partida</p>
            <div className="inline-flex rounded-xl bg-gray-100 p-1 gap-1">
              {([["meta", `Meta del mes · ${soles(meta)}`], ["promedio", `Promedio · ${soles(sede.hoy.ventas)}`]] as const).map(([k, t]) => (
                <button key={k} type="button" onClick={() => cambiar(setPartida)(k)} aria-pressed={partida === k}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg tabular-nums ${partida === k ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {!plan ? (
        <p className="text-sm text-gray-500">{sede.sede} todavía no tiene meses cerrados para partir.</p>
      ) : (
        <>
          <Punto sede={sede} plan={plan} mes={mes} partida={partida} />
          <CandadosFijos sede={sede} lista={lista} onToggle={(c) => void cambiarCandado(c)} deshabilitado={!datos.candadosGuardables} />
          <Caminos plan={plan} />
          <MezclaPerillas plan={plan} mezcla={mezcla} setMezcla={setMezcla} />
          <FijarPlan sede={sede} mes={mes} plan={plan} r={resultadoMezcla(plan, mezcla)} meta={meta} puntos={puntosUsados}
            fijado={datos.fijados[`${sede.businessId}|${mes}`] ?? null} guardable={datos.guardable} onFijado={onFijado} />
          <p className="text-[11px] text-gray-400">
            Los costos de partida son el promedio de {rango(sede.mesesBase)} (las mismas seis cifras del Dashboard).
          </p>
        </>
      )}
      <PlanesFijados datos={datos} />
    </div>
  );
}

function Punto({ sede, plan, mes, partida }: { sede: SedePlan; plan: PlanDelMes; mes: string; partida: Partida }) {
  const l = plan.lecturaPartida;
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2.5 text-sm text-gray-700 space-y-1 tabular-nums">
      <p>
        Hoy {sede.sede} deja un EBITDA de <b className="text-gray-900">{pct(plan.hoyPct)}</b> (promedio {rango(sede.mesesBase)}).
        Meta: <b className="text-primary">{pct(plan.metaPct)}</b>.
      </p>
      <p className="text-xs text-gray-600">
        En {nombreMes(mes)}, vendiendo {soles(plan.partida.ventas)} ({partida === "meta" ? "la meta del mes" : "el promedio"}) con los costos de hoy,
        el EBITDA sería <b className={l.ebitda < 0 ? "text-red-700" : "text-gray-900"}>{soles(l.ebitda)} ({pct(l.ebitdaPct)})</b>.
        {plan.yaLlega && <b className="text-emerald-700"> Ya llega a la meta sin mover nada.</b>}
      </p>
    </div>
  );
}

const CAMINO: Record<CaminoPlan["palanca"], { titulo: string; como: string }> = {
  ventas: { titulo: "Vender más", como: "Con los mismos costos fijos y el mismo costo variable." },
  variable: { titulo: "Bajar el costo variable", como: "Subir precios, comprar mejor o mermar menos." },
  fijos: { titulo: "Bajar los costos fijos", como: "Planilla, alquiler, servicios y demás fijos." },
};

function Caminos({ plan }: { plan: PlanDelMes }) {
  if (plan.yaLlega) return null;
  const p = plan.partida;
  const fijos = p.planilla + p.otrosFijos;
  return (
    <div>
      <h4 className="text-sm font-semibold text-gray-900">Con una sola palanca</h4>
      <p className="text-xs text-gray-500">Lo que hay que mover al mes para llegar a {pct(plan.metaPct)}, dejando las otras quietas.</p>
      <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
        {plan.caminos.map((c) => (
          <div key={c.palanca} className="rounded-xl border border-gray-200 p-3">
            <p className="text-xs font-semibold text-gray-800">{CAMINO[c.palanca].titulo}</p>
            {c.soles === null ? (
              <p className="mt-1 text-sm text-gray-500">Sola no alcanza.{c.palanca === "fijos" && <span className="block text-[11px]">Sin candado se pueden recortar hasta {soles(plan.fijosLibres)}.</span>}</p>
            ) : (
              <>
                <p className="mt-1 text-xl font-semibold text-gray-900 tabular-nums">{c.palanca === "ventas" ? "+" : "−"}{soles(c.soles)}</p>
                <p className="text-xs text-gray-600 tabular-nums">
                  {c.palanca === "ventas" && <>al mes: vender {soles(p.ventas + c.soles)}</>}
                  {c.palanca === "variable" && c.puntos !== null && <>al mes: de {pct(p.variablePct)} a {pct(p.variablePct - c.puntos)} de la venta</>}
                  {c.palanca === "fijos" && <>al mes: de {soles(fijos)} a {soles(fijos - c.soles)}</>}
                </p>
                {c.tocaPlanilla && <p className="mt-1 text-[11px] text-amber-700">Los otros fijos sin candado son {soles(p.otrosFijos - plan.piso.otros)}: el resto saldría de la planilla.</p>}
              </>
            )}
            <p className="mt-1.5 text-[11px] text-gray-400 leading-snug">{CAMINO[c.palanca].como}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function MezclaPerillas({ plan, mezcla, setMezcla }: { plan: PlanDelMes; mezcla: Mezcla; setMezcla: (m: Mezcla) => void }) {
  const p = plan.partida;
  const r = resultadoMezcla(plan, mezcla);
  const topeVentas = Math.max(1000, Math.ceil(((plan.caminos[0].soles ?? p.ventas * 0.2) * 1.5) / 100) * 100);
  const topeFijos = Math.floor(plan.fijosLibres / 50) * 50;
  const topeVariable = Math.max(5, Math.ceil((plan.caminos[1].puntos ?? 5) * 1.5));
  return (
    <div className="rounded-xl border border-gray-200 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-gray-900">La mezcla: mueve las tres</h4>
          <p className="text-xs text-gray-500">En la vida real se combinan. Mueve cada perilla y mira si llegas.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setMezcla(repartir(plan))} disabled={plan.yaLlega}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-primary text-white hover:opacity-90 disabled:opacity-40">Repartir en tercios</button>
          <button type="button" onClick={() => setMezcla(SIN_MEZCLA)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200">Volver a cero</button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Perilla titulo="Vender de más" valor={mezcla.ventasMas} max={topeVentas} paso={100}
          texto={mezcla.ventasMas > 0 ? `+${soles(mezcla.ventasMas)}` : "S/ 0"} nota={`Venta: ${soles(r.palancas.ventas)}`}
          onChange={(v) => setMezcla({ ...mezcla, ventasMas: v })} />
        <Perilla titulo="Bajar el costo variable" valor={mezcla.variableMenos} max={topeVariable} paso={0.1}
          texto={mezcla.variableMenos > 0 ? `−${mezcla.variableMenos.toFixed(1)} puntos` : "0 puntos"} nota={`${pct(r.palancas.variablePct)} de la venta${mezcla.variableMenos > 0 ? ` = −${soles((mezcla.variableMenos / 100) * r.palancas.ventas)} al mes` : ""}`}
          onChange={(v) => setMezcla({ ...mezcla, variableMenos: Math.round(v * 10) / 10 })} />
        <Perilla titulo="Bajar los costos fijos" valor={Math.min(mezcla.fijosMenos, plan.fijosLibres)} max={topeFijos} paso={50}
          texto={mezcla.fijosMenos > 0 ? `−${soles(mezcla.fijosMenos)}` : "S/ 0"} nota={`Fijos: ${soles(r.palancas.planilla + r.palancas.otrosFijos)}${r.palancas.planilla < p.planilla ? " · toca la planilla" : ""}${topeFijos <= 0 ? " · todo tiene candado" : ""}`}
          onChange={(v) => setMezcla({ ...mezcla, fijosMenos: v })} />
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-[11px] text-gray-500 text-right">
              <th className="text-left font-medium py-1"></th>
              <th className="font-medium py-1 px-2">Sin mover nada</th>
              <th className="font-medium py-1 px-2">Con tu mezcla</th>
              <th className="font-medium py-1 pl-2">Diferencia</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            <Fila etiqueta="Venta" a={p.ventas} b={r.palancas.ventas} />
            <Fila etiqueta="Costo variable" a={plan.lecturaPartida.variables} b={r.lectura.variables} />
            <Fila etiqueta="Costos fijos" a={plan.lecturaPartida.fijos} b={r.lectura.fijos} />
            <tr className="font-semibold">
              <td className="py-1.5 text-gray-900">EBITDA</td>
              <td className="py-1.5 px-2 text-right">{soles(plan.lecturaPartida.ebitda)} <span className="text-xs font-normal text-gray-500">({pct(plan.lecturaPartida.ebitdaPct)})</span></td>
              <td className={`py-1.5 px-2 text-right ${r.llega ? "text-emerald-700" : "text-gray-900"}`}>{soles(r.lectura.ebitda)} <span className="text-xs font-normal">({pct(r.lectura.ebitdaPct)})</span></td>
              <td className="py-1.5 pl-2 text-right">{dif(r.lectura.ebitda - plan.lecturaPartida.ebitda)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className={`mt-2 text-sm font-medium ${r.llega ? "text-emerald-700" : "text-amber-700"}`}>
        {r.llega ? `Llegas a la meta de ${pct(plan.metaPct)}.` : `Te faltan ${r.faltan.toFixed(1)} puntos para llegar a ${pct(plan.metaPct)}.`}
      </p>
    </div>
  );
}

const dif = (n: number) => (Math.round(n) === 0 ? "—" : `${n > 0 ? "+" : "−"}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`);

function Fila({ etiqueta, a, b }: { etiqueta: string; a: number; b: number }) {
  return (
    <tr>
      <td className="py-1.5 text-gray-700">{etiqueta}</td>
      <td className="py-1.5 px-2 text-right text-gray-700">{soles(a)}</td>
      <td className="py-1.5 px-2 text-right text-gray-900">{soles(b)}</td>
      <td className="py-1.5 pl-2 text-right text-gray-600">{dif(b - a)}</td>
    </tr>
  );
}

function Perilla({ titulo, valor, max, paso, texto, nota, onChange }: {
  titulo: string; valor: number; max: number; paso: number; texto: string; nota: string; onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-gray-700">{titulo}</span>
        <span className="text-sm font-semibold text-gray-900 tabular-nums">{texto}</span>
      </div>
      <input type="range" aria-label={titulo} min={0} max={Math.max(max, valor)} step={paso} value={valor}
        onChange={(e) => onChange(Number(e.target.value))} className="mt-2 w-full accent-[#004C40]" />
      <p className="text-[11px] text-gray-500 tabular-nums">{nota}</p>
    </div>
  );
}

// ─────────────── Candados (fase 3, 7-dic-2026: vinieron de las palancas del Dashboard) ───────────────

const bonita = (c: string) => c.charAt(0) + c.slice(1).toLowerCase();

function CandadosFijos({ sede, lista, onToggle, deshabilitado }: { sede: SedePlan; lista: string[]; onToggle: (c: string) => void; deshabilitado: boolean }) {
  const [abierto, setAbierto] = useState(false);
  // Las categorías fijas que la sede sí gasta, de la que más pesa a la que menos; la planilla primero.
  const categorias = [...new Set(["PLANILLA", ...Object.keys(sede.promedio)])]
    .filter((c) => admiteCandado(c) && (c === "PLANILLA" || (sede.promedio[c] ?? 0) > 0))
    .sort((a, b) => (a === "PLANILLA" ? -1 : b === "PLANILLA" ? 1 : (sede.promedio[b] ?? 0) - (sede.promedio[a] ?? 0)));
  return (
    <div className="text-xs text-gray-600">
      <p>
        <Lock className="inline w-3.5 h-3.5 -mt-0.5 mr-1 text-gray-500" aria-hidden />
        No se recortan (candado): <b className="text-gray-800">{lista.length ? lista.map(bonita).join(", ") : "ninguno"}</b>.{" "}
        <button type="button" onClick={() => setAbierto(!abierto)} className="font-medium text-primary hover:underline">{abierto ? "Listo" : "Cambiar"}</button>
      </p>
      {abierto && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {categorias.map((c) => {
            const fijo = lista.includes(c);
            const Icono = fijo ? Lock : LockOpen;
            return (
              <button key={c} type="button" disabled={deshabilitado} onClick={() => onToggle(c)} aria-pressed={fijo}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium tabular-nums disabled:opacity-50 ${fijo ? "bg-gray-800 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>
                <Icono className="w-3 h-3" aria-hidden />{bonita(c)}{c !== "PLANILLA" && <span className="opacity-70"> · {soles(sede.promedio[c] ?? 0)}</span>}
              </button>
            );
          })}
          <p className="basis-full text-[11px] text-gray-400">Con candado, la categoría queda en su promedio real: ni los caminos ni las perillas la recortan, y el presupuesto la deja igual. Se guarda al tocar.</p>
        </div>
      )}
    </div>
  );
}

// ─────────────── Fase 2 · fijar el plan ───────────────

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "short", timeZone: "America/Lima" });

function FijarPlan({ sede, mes, plan, r, meta, puntos, fijado, guardable, onFijado }: {
  sede: SedePlan; mes: string; plan: PlanDelMes; r: ResultadoMezcla; meta: number | null; puntos: number;
  fijado: PlanFijado | null; guardable: boolean; onFijado: () => void;
}) {
  const { showToast } = useToast();
  const [cambiarMeta, setCambiarMeta] = useState(true);
  const [confirmar, setConfirmar] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = r.palancas;
  const ventaMeta = Math.round(p.ventas / 10) * 10;
  const metaCambia = meta === null || Math.abs(meta - ventaMeta) >= 1;
  const tieneBono = sede.businessId !== 1;

  if (!guardable) return <p className="text-xs text-amber-700">Para fijar el plan falta la tabla del plan en la base de datos.</p>;

  async function fijar() {
    setBusy(true);
    const res = await fijarPlanDelMes({
      businessId: sede.businessId, mes,
      palancas: { ventas: p.ventas, variablePct: p.variablePct, planilla: p.planilla, otrosFijos: p.otrosFijos },
      metaPct: plan.metaPct, hoyPct: plan.hoyPct, puntos, baseMeses: sede.mesesBase, cambiarMeta: cambiarMeta && metaCambia,
    });
    setBusy(false);
    setConfirmar(false);
    if (!res.ok) { showToast(res.error, "error"); return; }
    const partes = [
      `Plan de ${sede.sede} para ${nombreMes(mes)} fijado`,
      res.data.presupuesto === "borrador" ? "presupuesto guardado como borrador" : "el presupuesto ya estaba aprobado y no se tocó",
      res.data.meta === "cambiada" ? `meta de venta: ${soles(ventaMeta)}` : null,
    ].filter(Boolean);
    showToast(partes.join(" · ") + ".", "success");
    onFijado();
  }

  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 sm:p-4">
      <h4 className="text-sm font-semibold text-gray-900">Fijar este plan</h4>
      <p className="text-xs text-gray-600">Lo que marcan las perillas pasa a ser el plan de {sede.sede} para {nombreMes(mes)}. Al cerrar el mes lo ves contra el real.</p>
      {fijado && (
        <p className="mt-1.5 text-xs text-gray-700 tabular-nums">
          Ya hay un plan fijado{fijado.actualizadoPor ? ` por ${fijado.actualizadoPor}` : ""} el {fechaCorta(fijado.actualizadoEl)}: venta {soles(fijado.palancas.ventas)},
          EBITDA meta {pct(fijado.metaPct)}. Fijar de nuevo lo reemplaza.
        </p>
      )}
      <ul className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
        <li className="rounded-lg bg-white px-2.5 py-1.5"><span className="block text-[11px] text-gray-500">Venta</span><b className="text-gray-900">{soles(p.ventas)}</b></li>
        <li className="rounded-lg bg-white px-2.5 py-1.5"><span className="block text-[11px] text-gray-500">Costo variable</span><b className="text-gray-900">{pct(p.variablePct)}</b></li>
        <li className="rounded-lg bg-white px-2.5 py-1.5"><span className="block text-[11px] text-gray-500">Costos fijos</span><b className="text-gray-900">{soles(p.planilla + p.otrosFijos)}</b></li>
        <li className="rounded-lg bg-white px-2.5 py-1.5"><span className="block text-[11px] text-gray-500">EBITDA meta</span><b className="text-primary">{pct(plan.metaPct)}</b></li>
      </ul>
      {!r.llega && (
        <p className="mt-2 text-xs text-amber-700">Con estas perillas el mes da {pct(r.lectura.ebitdaPct)}, no {pct(plan.metaPct)}. Puedes fijarlo igual: la meta queda en {pct(plan.metaPct)}.</p>
      )}
      <ul className="mt-2 space-y-0.5 text-[11px] text-gray-600 list-disc pl-4">
        <li>Los costos pasan al presupuesto del mes como <b>borrador</b>, repartidos por categoría como en tu historial. Lo apruebas en Grupo → Presupuesto. Si ya está aprobado, no se toca.</li>
        <li>Se guarda la meta de EBITDA del mes.</li>
      </ul>
      {metaCambia && (
        <label className="mt-2 flex items-start gap-2 text-xs text-gray-700">
          <input type="checkbox" checked={cambiarMeta} onChange={(e) => setCambiarMeta(e.target.checked)} className="mt-0.5 accent-[#004C40]" />
          <span>
            Cambiar también la meta de venta a <b>{soles(ventaMeta)}</b>{meta !== null ? <> (hoy {soles(meta)})</> : null}.
            {tieneBono ? " Es la misma meta del bono del equipo." : " Atelier no tiene bono: solo cambia la meta."}
          </span>
        </label>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!confirmar ? (
          <button type="button" onClick={() => setConfirmar(true)} className="px-3 py-2 text-sm font-medium rounded-lg bg-primary text-white hover:opacity-90">Fijar este plan</button>
        ) : (
          <>
            <button type="button" onClick={fijar} disabled={busy} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg bg-primary text-white hover:opacity-90 disabled:opacity-50">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Sí, fijar el plan de {nombreMes(mes)}
            </button>
            <button type="button" onClick={() => setConfirmar(false)} disabled={busy} className="px-3 py-2 text-sm font-medium rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200">Cancelar</button>
          </>
        )}
      </div>
    </div>
  );
}

// ─────────────── Fase 2 · planes fijados contra el real ───────────────

function PlanesFijados({ datos }: { datos: DatosPlan }) {
  const nombre = (id: number) => datos.sedes.find((s) => s.businessId === id)?.sede ?? "";
  const porVenir: FilaHistorial[] = Object.values(datos.fijados)
    .sort((a, b) => a.mes.localeCompare(b.mes) || a.businessId - b.businessId)
    .map((f) => ({ businessId: f.businessId, sede: nombre(f.businessId), fijado: f, comparacion: planContraReal(f, null) }));
  const filas = [...porVenir, ...datos.historial];
  return (
    <div>
      <h4 className="text-sm font-semibold text-gray-900">Planes fijados</h4>
      {filas.length === 0 ? (
        <p className="text-xs text-gray-500">Todavía no hay planes fijados. Cuando cierre un mes con plan, aquí verás el plan contra el real.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="text-[11px] text-gray-500 text-right">
                <th className="text-left font-medium py-1">Mes</th>
                <th className="text-left font-medium py-1 px-2">Sede</th>
                <th className="font-medium py-1 px-2">Venta plan / real</th>
                <th className="font-medium py-1 px-2">Variable plan / real</th>
                <th className="font-medium py-1 px-2">Fijos plan / real</th>
                <th className="font-medium py-1 px-2">EBITDA meta / real</th>
                <th className="font-medium py-1 pl-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filas.map(({ businessId, sede, fijado, comparacion: c }) => (
                <tr key={`${businessId}|${fijado.mes}`}>
                  <td className="py-1.5 text-gray-800">{nombreMes(fijado.mes)}</td>
                  <td className="py-1.5 px-2 text-gray-800">{sede}</td>
                  <td className="py-1.5 px-2 text-right">{soles(c.plan.ventas)} / {c.real ? soles(c.real.ventas) : "—"}</td>
                  <td className="py-1.5 px-2 text-right">{pct(c.plan.variablePct)} / {c.real ? pct(c.real.variablePct) : "—"}</td>
                  <td className="py-1.5 px-2 text-right">{soles(c.plan.fijos)} / {c.real ? soles(c.real.fijos) : "—"}</td>
                  <td className="py-1.5 px-2 text-right">{pct(fijado.metaPct)} / {c.real ? <b className={c.llego ? "text-emerald-700" : "text-red-700"}>{pct(c.real.ebitdaPct)}</b> : "—"}</td>
                  <td className="py-1.5 pl-2 text-right">
                    {c.llego === null
                      ? <span className="text-[10px] uppercase text-gray-400">{fijado.mes >= datos.mesActual ? "Por cerrar" : "Sin cierre"}</span>
                      : <span className={`text-[10px] font-semibold rounded-full px-1.5 py-0.5 ${c.llego ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                          {c.llego ? "Llegó" : `${c.diferenciaPuntos!.toFixed(1)} pts`}
                        </span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
