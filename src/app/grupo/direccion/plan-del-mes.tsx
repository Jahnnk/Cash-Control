"use client";

/**
 * Plan del mes · palancas (7-dic-2026, Sistema de Dirección). Pedido de Jahnn: «si al mes siguiente quiero +3% de
 * rentabilidad, necesitaría S/ … en ventas y reducir S/ … mis costos variables o fijos».
 *   1. Eliges sede, mes y cuántos puntos de EBITDA quieres subir sobre el de hoy.
 *   2. Tres caminos de una sola palanca, en soles.
 *   3. La mezcla: tres perillas y el resultado.
 * Fase 1: solo simula, no guarda nada. Motor: lib/plan-del-mes.ts.
 */

import { useEffect, useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { SeccionDesplegable } from "@/components/productos/ui";
import { getPlanDelMes, type DatosPlan, type SedePlan } from "@/app/actions/plan-del-mes";
import { planDelMes, repartir, resultadoMezcla, SIN_MEZCLA, type CaminoPlan, type Mezcla, type PlanDelMes } from "@/lib/plan-del-mes";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
const rango = (meses: string[]) => meses.length === 0 ? "" : `${MESES_CORTOS[Number(meses[0].slice(5, 7)) - 1]}–${MESES_CORTOS[Number(meses.at(-1)!.slice(5, 7)) - 1]}`;
const soles = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
const pct = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
const PASO_PUNTOS = 0.5;

type Partida = "meta" | "promedio";

export function PlanDelMesPalancas() {
  const [datos, setDatos] = useState<DatosPlan | null | "error">(null);
  useEffect(() => {
    getPlanDelMes().then((r) => setDatos(r.ok ? r.data : "error")).catch(() => setDatos("error"));
  }, []);

  const resumen = datos && datos !== "error" && (
    <p className="text-xs text-gray-600 tabular-nums">
      EBITDA hoy: {datos.sedes.filter((s) => s.hoy).map((s, i) => (
        <span key={s.businessId}>{i > 0 && " · "}{s.sede} <b className="text-gray-900">{pct(planDelMes(s.hoy!, s.hoy!.ventas, 0).hoyPct)}</b></span>
      ))}
    </p>
  );

  return (
    <SeccionDesplegable
      titulo="Plan del mes · palancas"
      subtitulo="Quiero subir mi EBITDA X puntos: ¿cuánto tengo que vender de más, o cuánto bajar los costos variables o fijos?"
      resumen={resumen}
    >
      <div className="px-4 pb-4 sm:px-6 sm:pb-6">
        {datos === null && <div className="h-48 rounded-xl bg-gray-50 motion-safe:animate-pulse" aria-label="Cargando el plan" />}
        {datos === "error" && <p className="text-sm text-red-600">No se pudo armar el plan del mes.</p>}
        {datos && datos !== "error" && <Planificador datos={datos} />}
      </div>
    </SeccionDesplegable>
  );
}

function Planificador({ datos }: { datos: DatosPlan }) {
  const [sedeId, setSedeId] = useState(datos.sedes[0]?.businessId ?? 2);
  // Por defecto, el mes siguiente («si al mes siguiente quiero…»).
  const [mes, setMes] = useState(datos.meses[1] ?? datos.meses[0]);
  const [puntos, setPuntos] = useState(3);
  const [partidaElegida, setPartida] = useState<Partida>("meta");
  const [mezcla, setMezcla] = useState<Mezcla>(SIN_MEZCLA);

  const sede = datos.sedes.find((s) => s.businessId === sedeId) ?? datos.sedes[0];
  const meta = sede?.metas[mes] ?? null;
  const partida: Partida = meta === null ? "promedio" : partidaElegida;
  const plan = useMemo(() => {
    if (!sede?.hoy) return null;
    return planDelMes(sede.hoy, partida === "meta" && meta !== null ? meta : sede.hoy.ventas, puntos);
  }, [sede, partida, meta, puntos]);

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
        <div>
          <p className="text-[11px] font-medium text-gray-500 mb-1">Subir el EBITDA</p>
          <div className="inline-flex items-center rounded-lg border border-gray-300 bg-white">
            <button type="button" aria-label="Menos puntos" onClick={() => cambiar(setPuntos)(Math.max(0, puntos - PASO_PUNTOS))} className="p-2 text-gray-600 hover:bg-gray-50 rounded-l-lg"><Minus className="w-4 h-4" /></button>
            <span className="px-2 text-sm font-semibold text-gray-900 tabular-nums min-w-20 text-center">+{puntos.toFixed(1)} puntos</span>
            <button type="button" aria-label="Más puntos" onClick={() => cambiar(setPuntos)(Math.min(30, puntos + PASO_PUNTOS))} className="p-2 text-gray-600 hover:bg-gray-50 rounded-r-lg"><Plus className="w-4 h-4" /></button>
          </div>
        </div>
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
          <Caminos plan={plan} />
          <MezclaPerillas plan={plan} mezcla={mezcla} setMezcla={setMezcla} />
          <p className="text-[11px] text-gray-400">
            Solo simula: no guarda nada ni cambia la meta ni el presupuesto. Los costos son el promedio de {rango(sede.mesesBase)} (las mismas cifras de las palancas del Dashboard).
          </p>
        </>
      )}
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
              <p className="mt-1 text-sm text-gray-500">Sola no alcanza.</p>
            ) : (
              <>
                <p className="mt-1 text-xl font-semibold text-gray-900 tabular-nums">{c.palanca === "ventas" ? "+" : "−"}{soles(c.soles)}</p>
                <p className="text-xs text-gray-600 tabular-nums">
                  {c.palanca === "ventas" && <>al mes: vender {soles(p.ventas + c.soles)}</>}
                  {c.palanca === "variable" && c.puntos !== null && <>al mes: de {pct(p.variablePct)} a {pct(p.variablePct - c.puntos)} de la venta</>}
                  {c.palanca === "fijos" && <>al mes: de {soles(fijos)} a {soles(fijos - c.soles)}</>}
                </p>
                {c.tocaPlanilla && <p className="mt-1 text-[11px] text-amber-700">Los otros fijos son {soles(p.otrosFijos)}: el resto saldría de la planilla.</p>}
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
  const fijos = p.planilla + p.otrosFijos;
  const topeVentas = Math.max(1000, Math.ceil(((plan.caminos[0].soles ?? p.ventas * 0.2) * 1.5) / 100) * 100);
  const topeFijos = Math.max(500, Math.ceil((fijos * 0.3) / 50) * 50);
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
        <Perilla titulo="Bajar los costos fijos" valor={mezcla.fijosMenos} max={topeFijos} paso={50}
          texto={mezcla.fijosMenos > 0 ? `−${soles(mezcla.fijosMenos)}` : "S/ 0"} nota={`Fijos: ${soles(r.palancas.planilla + r.palancas.otrosFijos)}${mezcla.fijosMenos > p.otrosFijos ? " · toca la planilla" : ""}`}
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
