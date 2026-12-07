"use client";

/**
 * Sistema de Dirección → Objetivos mensuales (antes «Plan del mes», 7-dic-2026). Pedido de Jahnn:
 *   1. Lo primero es el año, como un calendario.
 *   2. El mapa del año: meta de venta y de EBITDA de cada sede, mes a mes, agrupado por trimestre (abierto).
 *   3. Cada trimestre (plegado; abre el del mes que viene): cada mes contra el mismo mes del año anterior,
 *      venta (meta, vendido el año pasado, % de aumento) y EBITDA (meta, real del año pasado, puntos de más).
 *   4. Palancas: cómo llegar a la meta de EBITDA del mes (plegado).
 *   5. La escalera del EBITDA: sube parejo hasta la meta de diciembre; se ajusta mes a mes (plegado).
 *   6. Utilidad neta mes a mes y el editor de metas de venta (plegados, como antes).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Loader2 } from "lucide-react";
import { SeccionDesplegable } from "@/components/productos/ui";
import { useToast } from "@/components/toast-provider";
import { MetasVentasPlan } from "@/app/grupo/incentivos/metas-ventas-plan";
import { PlanDelMesPalancas } from "./plan-del-mes";
import { SeccionUtilidad } from "./metas-client";
import { getUtilidadNetaMeses, type CeldaMetaVentas, type MetasTrimestre, type UtilidadMeses } from "@/app/actions/metas-empresa";
import {
  getObjetivosAnio, getPartidasEscalera, guardarMetasEbitda,
  type EbitdaMes, type ObjetivosAnio, type PartidaEscalera,
} from "@/app/actions/objetivos";
import { diferenciaPuntos, escaleraEbitda, mesesDelAnio, pasoMensual } from "@/lib/escalera-ebitda";
import type { TonoMeta } from "@/lib/metas-avance";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const INICIALES = ["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1];
const mesCorto = (mes: string) => `${MESES_CORTOS[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
const soles = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
/** Con céntimos: las dos cifras que se comparan (meta y lo vendido el año pasado). */
const soles2 = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.abs(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
/** «+14.87%»: el aumento de la meta de venta, con dos decimales. */
const aumento = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}%`;
const puntos = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)} pts`;
/** Atelier (1) y Fonavi (2) se separaron en marzo 2026: antes de abril 2026 no hay venta de cada una por separado. */
const eranUnaSola = (businessId: number, mes: string) => (businessId === 1 || businessId === 2) && mes < "2026-04";
const hoyLima = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
const mesSiguiente = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
};

const TONO: Record<TonoMeta, { texto: string; barra: string; chip: string; palabra: string }> = {
  bien: { texto: "text-emerald-700", barra: "bg-emerald-600", chip: "bg-emerald-50 text-emerald-700", palabra: "Al ritmo" },
  ojo: { texto: "text-amber-700", barra: "bg-amber-500", chip: "bg-amber-50 text-amber-700", palabra: "Un poco atrás" },
  mal: { texto: "text-red-700", barra: "bg-red-500", chip: "bg-red-50 text-red-700", palabra: "Atrás" },
  neutro: { texto: "text-gray-700", barra: "bg-primary", chip: "bg-gray-100 text-gray-600", palabra: "" },
};

const SIN_EBITDA: EbitdaMes = { meta: null, real: null, anioPasado: null };

export function ObjetivosClient() {
  // Por defecto, el año del mes que viene (en diciembre ya se mira el año siguiente).
  const [anio, setAnio] = useState(() => Number(mesSiguiente(hoyLima().slice(0, 7)).slice(0, 4)));
  const [datos, setDatos] = useState<ObjetivosAnio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [utilidad, setUtilidad] = useState<UtilidadMeses | null | "error">(null);
  // Cambia cuando se guarda algo: los hijos que leen sus propios datos vuelven a leer.
  const [version, setVersion] = useState(0);

  const cargar = useCallback(async (a: number) => {
    const r = await getObjetivosAnio(a);
    if (r.ok) { setDatos(r.data); setError(null); } else setError(r.error);
  }, []);

  useEffect(() => {
    let vivo = true;
    getObjetivosAnio(anio).then((r) => {
      if (!vivo) return;
      if (r.ok) { setDatos(r.data); setError(null); } else setError(r.error);
    });
    return () => { vivo = false; };
  }, [anio]);

  useEffect(() => {
    getUtilidadNetaMeses(hoyLima().slice(0, 7), 6).then((r) => setUtilidad(r.ok ? r.data : "error")).catch(() => setUtilidad("error"));
  }, []);

  const actual = datos?.anio === anio ? datos : null;
  const recargar = () => { void cargar(anio); setVersion((v) => v + 1); };

  return (
    <div className="space-y-4">
      <SelectorAnio anio={anio} anios={datos?.anios ?? [anio - 1, anio]} mesActual={hoyLima().slice(0, 7)} onElegir={setAnio} />

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!actual && !error && <div className="h-64 rounded-2xl bg-gray-50 motion-safe:animate-pulse" aria-label="Cargando los objetivos" />}
      {actual && (
        <>
          <MapaDelAnio datos={actual} />
          {actual.trimestres.map((t) => <Trimestre key={t.trimestre} t={t} datos={actual} />)}
        </>
      )}

      <PlanDelMesPalancas key={`palancas-${version}`} onFijado={recargar} />
      {actual && <EscaleraEbitda datos={actual} onGuardado={recargar} />}
      <SeccionUtilidad utilidad={utilidad} />
      <MetasVentasPlan onGuardado={recargar} />
    </div>
  );
}

/** El año, como una hoja de calendario: el año grande y sus doce meses (pasados en gris, el de hoy marcado). */
function SelectorAnio({ anio, anios, mesActual, onElegir }: { anio: number; anios: number[]; mesActual: string; onElegir: (a: number) => void }) {
  return (
    <section className="bg-white rounded-2xl border border-gray-200/80 p-4 sm:p-5">
      <div className="flex items-center gap-2 text-gray-900">
        <CalendarDays className="w-4 h-4 text-primary" />
        <h2 className="text-[15px] font-semibold">Elige el año</h2>
      </div>
      <div className="mt-3 flex flex-wrap gap-3" role="radiogroup" aria-label="Año">
        {anios.map((a) => {
          const activo = a === anio;
          return (
            <button key={a} type="button" role="radio" aria-checked={activo} onClick={() => onElegir(a)}
              className={`w-44 rounded-xl border text-left overflow-hidden transition-colors ${activo ? "border-primary ring-2 ring-primary/30" : "border-gray-200 hover:border-gray-300"}`}>
              <div className={`px-3 py-1.5 text-sm font-semibold tabular-nums ${activo ? "bg-primary text-white" : "bg-gray-100 text-gray-800"}`}>{a}</div>
              <div className="grid grid-cols-6 gap-1 p-2">
                {INICIALES.map((ini, i) => {
                  const mes = `${a}-${String(i + 1).padStart(2, "0")}`;
                  const hoy = mes === mesActual;
                  return (
                    <span key={i} className={`text-[10px] text-center rounded py-0.5 tabular-nums ${hoy ? "bg-primary/15 text-primary font-semibold" : mes < mesActual ? "text-gray-300" : "text-gray-600"}`}>
                      {ini}
                    </span>
                  );
                })}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Todo el año de un vistazo: por sede, la meta de venta (y su % contra el año pasado) y la meta de EBITDA. */
function MapaDelAnio({ datos }: { datos: ObjetivosAnio }) {
  const sedes = datos.trimestres[0]?.sedes ?? [];
  const celda = (businessId: number, mes: string): CeldaMetaVentas | undefined =>
    datos.trimestres.flatMap((t) => t.sedes).find((s) => s.businessId === businessId)?.celdas.find((c) => c.mes === mes);
  const meses = mesesDelAnio(datos.anio);
  return (
    <section className="bg-white rounded-2xl border border-gray-200/80 p-4 sm:p-6">
      <h2 className="text-[15px] font-semibold text-gray-900">Objetivos {datos.anio}</h2>
      <p className="text-xs text-gray-500 mt-1">En cada mes: la meta de venta, cuánto sube contra el mismo mes del año anterior y la meta de EBITDA.</p>
      <div className="mt-4 overflow-x-auto -mx-1">
        <table className="w-full min-w-[60rem] text-xs tabular-nums border-separate border-spacing-0">
          <thead>
            <tr>
              <th className="sticky left-0 bg-white" />
              {[1, 2, 3, 4].map((q) => (
                <th key={q} colSpan={3} className="px-1 pb-1">
                  <span className="block rounded-md bg-gray-100 py-1 text-[11px] font-semibold text-gray-700">Trimestre {q}</span>
                </th>
              ))}
            </tr>
            <tr className="text-gray-500">
              <th className="sticky left-0 bg-white text-left font-medium py-1.5 px-1">Sede</th>
              {meses.map((m) => (
                <th key={m} className={`font-medium py-1.5 px-1 text-center ${m === datos.mesActual ? "text-primary" : ""}`}>{MESES_CORTOS[Number(m.slice(5, 7)) - 1]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sedes.map((s) => (
              <tr key={s.businessId}>
                <td className="sticky left-0 bg-white py-2 pr-2 pl-1 font-semibold text-gray-900 border-t border-gray-100 align-top">{s.sede}</td>
                {meses.map((m) => {
                  const c = celda(s.businessId, m);
                  const e = datos.ebitda[`${s.businessId}|${m}`] ?? SIN_EBITDA;
                  const llego = e.real !== null && e.meta !== null ? e.real >= e.meta - 0.1 : null;
                  return (
                    <td key={m} className={`py-2 px-1 text-center border-t border-gray-100 align-top ${m === datos.mesActual ? "bg-primary/5" : ""}`}>
                      <span className="block font-semibold text-gray-900">{c?.meta != null ? `S/ ${(c.meta / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}k` : "—"}</span>
                      {c?.aumentoPct != null
                        ? <span className={`block text-[10px] ${c.aumentoPct >= 0 ? "text-emerald-700" : "text-red-700"}`}>{c.anioPasado.estimado ? "≈" : ""}{aumento(c.aumentoPct)}</span>
                        : <span className="block text-[10px] text-gray-300">—</span>}
                      {e.meta !== null ? (
                        <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${llego === true ? "bg-emerald-50 text-emerald-700" : llego === false ? "bg-red-50 text-red-700" : "bg-primary/10 text-primary"}`}
                          title={e.real !== null ? `Real: ${pct1(e.real)}` : "Meta de EBITDA"}>
                          {pct1(e.meta)}
                        </span>
                      ) : <span className="mt-1 block text-[10px] text-gray-300">sin meta</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-500">
        <span><b className="text-gray-800">S/ 41.5k</b> = meta de venta</span>
        <span><b className="text-emerald-700">+5.10%</b> = sube contra el mismo mes del año anterior (≈ = estimado)</span>
        <span><span className="rounded px-1 bg-primary/10 text-primary font-semibold">16.1%</span> = meta de EBITDA; verde = llegó, rojo = no llegó</span>
      </div>
    </section>
  );
}

function Trimestre({ t, datos }: { t: MetasTrimestre; datos: ObjetivosAnio }) {
  const q = Number(t.trimestre.slice(5));
  const proximo = mesSiguiente(datos.mesActual);
  // Abre solo el trimestre del mes que viene: lo demás, a demanda.
  const abierta = t.meses.includes(proximo);
  const resumen = (
    <p className="text-xs text-gray-600 tabular-nums">
      {t.sedes.map((s, i) => {
        const fin = datos.ebitda[`${s.businessId}|${t.meses[2]}`]?.meta ?? null;
        return (
          <span key={s.businessId}>
            {i > 0 && " · "}{s.sede} {s.total.meta !== null ? <b className="text-gray-900">{soles(s.total.meta)}</b> : "sin meta"}
            {s.total.aumentoPct !== null && <span className={s.total.aumentoPct >= 0 ? "text-emerald-700" : "text-red-700"}> {aumento(s.total.aumentoPct)}</span>}
            {fin !== null && <span className="text-primary"> · EBITDA {pct1(fin)}</span>}
          </span>
        );
      })}
    </p>
  );
  return (
    <SeccionDesplegable
      titulo={`Trimestre ${q} · ${MESES[Number(t.meses[0].slice(5, 7)) - 1]} a ${MESES[Number(t.meses[2].slice(5, 7)) - 1]} ${t.trimestre.slice(0, 4)}`}
      subtitulo="Cada mes contra el mismo mes del año anterior: la venta y el EBITDA."
      resumen={resumen}
      abiertaAlInicio={abierta}
    >
      <div className="px-4 pb-4 sm:px-6 sm:pb-6 space-y-3">
        {t.sedes.map((s) => (
          <article key={s.businessId} className="rounded-xl border border-gray-200 p-3 sm:p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="text-sm font-semibold text-gray-900">{s.sede}</h3>
              <p className="text-xs text-gray-600 tabular-nums">
                Meta del trimestre: {s.total.meta !== null ? <b className="text-gray-900">{soles(s.total.meta)}</b> : "falta la meta de algún mes"}
                {s.total.aumentoPct !== null && s.total.anioPasado !== null && (
                  <> · <b className={s.total.aumentoPct >= 0 ? "text-emerald-700" : "text-red-700"}>{aumento(s.total.aumentoPct)}</b> vs {s.total.anioPasadoEstimado ? "≈ " : ""}{soles(s.total.anioPasado)}</>
                )}
              </p>
            </div>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2">
              {s.celdas.map((c) => (
                <CeldaObjetivo key={c.mes} c={c} businessId={s.businessId} e={datos.ebitda[`${s.businessId}|${c.mes}`] ?? SIN_EBITDA} />
              ))}
            </div>
          </article>
        ))}
      </div>
    </SeccionDesplegable>
  );
}

/** Un mes de una sede: venta y EBITDA, cada uno «meta de este año vs el mismo mes del año pasado». */
function CeldaObjetivo({ c, businessId, e }: { c: CeldaMetaVentas; businessId: number; e: EbitdaMes }) {
  const tono = TONO[c.tono];
  const enCurso = c.estado === "en_curso";
  const antes = mesCorto(c.anioPasado.mes);
  const ahora = mesCorto(c.mes);
  const subeEbitda = diferenciaPuntos(e.meta, e.anioPasado);
  const contraMeta = diferenciaPuntos(e.real, e.meta);
  return (
    <div className={`rounded-lg p-3 ${enCurso ? "bg-primary/5 ring-1 ring-primary/30" : "bg-gray-50"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-gray-900">{nombreMes(c.mes)}</span>
        {c.estado === "futuro"
          ? <span className="text-[10px] uppercase text-gray-400">Por empezar</span>
          : c.tono !== "neutro" && <span className={`text-[10px] font-semibold rounded-full px-1.5 py-0.5 ${tono.chip}`}>{enCurso ? tono.palabra : c.tono === "bien" ? "Cumplida" : "No llegó"}</span>}
      </div>

      {/* Venta */}
      <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Venta</p>
      <dl className="mt-0.5 space-y-0.5 text-xs tabular-nums">
        <div className="flex justify-between gap-2"><dt className="text-gray-500">Meta {ahora}</dt><dd className="font-semibold text-gray-900">{c.meta !== null ? soles2(c.meta) : "sin meta"}</dd></div>
        <div className="flex justify-between gap-2">
          <dt className="text-gray-500">Vendido {antes}</dt>
          <dd className="text-gray-700" title={c.anioPasado.nota ?? undefined}>
            {c.anioPasado.vendido !== null ? `${c.anioPasado.estimado ? "≈ " : ""}${soles2(c.anioPasado.vendido)}` : "—"}
          </dd>
        </div>
      </dl>
      {c.aumentoPct !== null ? (
        <p className={`mt-1 text-lg font-bold tabular-nums ${c.aumentoPct >= 0 ? "text-emerald-700" : "text-red-700"}`}>
          {aumento(c.aumentoPct)} <span className="text-[11px] font-normal text-gray-500">{c.aumentoPct >= 0 ? "de aumento" : "menos"} que {antes}</span>
        </p>
      ) : (
        <p className="mt-1 text-[11px] text-gray-400 leading-snug">
          {c.meta === null && c.anioPasado.vendido !== null ? "Falta la meta de venta de este mes."
            : eranUnaSola(businessId, c.anioPasado.mes) ? `${antes}: Atelier y Fonavi eran una sola empresa.` : `Sin venta de ${antes} para comparar.`}
        </p>
      )}
      {c.anioPasado.estimado && eranUnaSola(businessId, c.anioPasado.mes) && (
        <p className="text-[10px] text-gray-400 leading-snug">≈ Estimado: Atelier y Fonavi eran una sola empresa; se repartió su venta.</p>
      )}
      {c.estado !== "futuro" && c.meta !== null && (
        <div className="mt-1.5">
          <p className="text-xs text-gray-500 tabular-nums">
            Vendido {ahora}: <b className={tono.texto}>{soles(c.vendido)}</b>{c.pct !== null && <> · {Math.round(c.pct)}%</>}
          </p>
          <Barra valor={c.vendido} meta={c.meta} clase={tono.barra} marca={enCurso ? c.esperadoHoy : null} className="mt-1" />
          {enCurso && c.necesitaPorDia !== null && c.falta !== null && c.falta > 0 && (
            <p className="mt-1 text-[11px] text-gray-600">Para llegar: <b className="text-gray-900">{soles(c.necesitaPorDia)} por día</b> en los {c.diasRestantes} días que quedan.</p>
          )}
        </div>
      )}

      {/* EBITDA */}
      <div className="mt-3 border-t border-gray-200 pt-2">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">EBITDA</p>
        <dl className="mt-0.5 space-y-0.5 text-xs tabular-nums">
          <div className="flex justify-between gap-2"><dt className="text-gray-500">Meta {ahora}</dt><dd className="font-semibold text-primary">{e.meta !== null ? pct1(e.meta) : "sin meta"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-gray-500">Real {antes}</dt><dd className="text-gray-700">{e.anioPasado !== null ? pct1(e.anioPasado) : "—"}</dd></div>
        </dl>
        {subeEbitda !== null ? (
          <p className={`mt-1 text-sm font-bold tabular-nums ${subeEbitda >= 0 ? "text-emerald-700" : "text-red-700"}`}>
            {puntos(subeEbitda)} <span className="text-[11px] font-normal text-gray-500">contra {antes}</span>
          </p>
        ) : e.meta !== null && (
          <p className="mt-1 text-[11px] text-gray-400">Sin EBITDA de {antes} (no había Excel de ese mes).</p>
        )}
        {e.real !== null && (
          <p className="mt-1 text-xs tabular-nums">
            Real {ahora}: <b className={contraMeta !== null && contraMeta < -0.1 ? "text-red-700" : "text-emerald-700"}>{pct1(e.real)}</b>
            {contraMeta !== null && <span className="text-gray-500"> · {contraMeta >= -0.1 ? "llegó" : `${puntos(contraMeta)} de la meta`}</span>}
          </p>
        )}
      </div>
    </div>
  );
}

function Barra({ valor, meta, clase, marca, className = "" }: { valor: number; meta: number; clase: string; marca?: number | null; className?: string }) {
  const ancho = Math.min(100, (valor / meta) * 100);
  return (
    <div className={`relative h-2 rounded-full bg-gray-200 ${className}`} role="meter" aria-valuemin={0} aria-valuemax={meta} aria-valuenow={valor}>
      <div className={`absolute inset-y-0 left-0 rounded-full ${clase}`} style={{ width: `${ancho}%` }} />
      {marca != null && marca > 0 && (
        <div className="absolute -top-1 -bottom-1 w-0.5 bg-gray-800" style={{ left: `${Math.min(100, (marca / meta) * 100)}%` }} title="Donde deberías ir hoy" />
      )}
    </div>
  );
}

// ─────────────────────────── La escalera del EBITDA ───────────────────────────

type FilaEdicion = { partida: string; final: string; meses: string[] };

/** La escalera: cada sede parte de su EBITDA de hoy y sube parejo hasta la meta de diciembre. Se ajusta mes a mes. */
function EscaleraEbitda({ datos, onGuardado }: { datos: ObjetivosAnio; onGuardado: () => void }) {
  const sedes = useMemo(() => (datos.trimestres[0]?.sedes ?? []).map((s) => ({ businessId: s.businessId, sede: s.sede })), [datos]);
  const meses = mesesDelAnio(datos.anio);
  const [partidas, setPartidas] = useState<PartidaEscalera[] | null | "error">(null);
  const [edicion, setEdicion] = useState<Record<number, FilaEdicion>>({});
  const [guardando, setGuardando] = useState(false);
  const { showToast } = useToast();

  const metaGuardada = useCallback((id: number, mes: string) => datos.ebitda[`${id}|${mes}`]?.meta ?? null, [datos]);

  // Lo que se edita parte de lo guardado; «Parte de» es el EBITDA de hoy. Se rehace cuando llegan datos nuevos
  // (cambio de año, guardado o partidas recién leídas), sin efecto: el patrón de «estado que sigue a las props».
  const inicial = (): Record<number, FilaEdicion> => Object.fromEntries(sedes.map((s) => {
    const hoy = partidas && partidas !== "error" ? partidas.find((p) => p.businessId === s.businessId)?.hoyPct ?? null : null;
    const final = metaGuardada(s.businessId, meses[11]);
    return [s.businessId, {
      partida: hoy !== null ? String(hoy) : "",
      final: final !== null ? String(final) : "",
      meses: meses.map((m) => { const v = metaGuardada(s.businessId, m); return v !== null ? String(v) : ""; }),
    }];
  }));
  const [origen, setOrigen] = useState<{ datos: ObjetivosAnio; partidas: typeof partidas } | null>(null);
  if (origen === null || origen.datos !== datos || origen.partidas !== partidas) {
    setOrigen({ datos, partidas });
    setEdicion(inicial());
  }

  const cargarPartidas = () => {
    if (partidas !== null) return;
    getPartidasEscalera().then((r) => setPartidas(r.ok ? r.data : "error")).catch(() => setPartidas("error"));
  };

  const editable = (mes: string) => mes >= datos.mesActual;
  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

  function repartir(id: number) {
    const f = edicion[id];
    const p = num(f?.partida ?? ""), fin = num(f?.final ?? "");
    if (p === null || fin === null || !Number.isFinite(p) || !Number.isFinite(fin)) { showToast("Escribe de dónde parte y la meta de diciembre.", "error"); return; }
    const e = escaleraEbitda(p, fin, 12);
    setEdicion((x) => ({ ...x, [id]: { ...f, meses: f.meses.map((v, i) => (editable(meses[i]) ? String(e[i]) : v)) } }));
  }

  const cambios = sedes.flatMap((s) => meses.flatMap((m, i) => {
    const v = num(edicion[s.businessId]?.meses[i] ?? "");
    if (!editable(m) || v === null || !Number.isFinite(v) || v === metaGuardada(s.businessId, m)) return [];
    return [{ businessId: s.businessId, mes: m, pct: v }];
  }));

  async function guardar() {
    setGuardando(true);
    const r = await guardarMetasEbitda(cambios);
    setGuardando(false);
    if (!r.ok) { showToast(r.error, "error"); return; }
    showToast(`Listo: ${r.data.guardadas} metas de EBITDA guardadas.`, "success");
    onGuardado();
  }

  const resumen = (
    <p className="text-xs text-gray-600 tabular-nums">
      Diciembre {datos.anio}: {sedes.map((s, i) => {
        const fin = metaGuardada(s.businessId, meses[11]);
        return <span key={s.businessId}>{i > 0 && " · "}{s.sede} <b className="text-gray-900">{fin !== null ? pct1(fin) : "sin meta"}</b></span>;
      })}
    </p>
  );

  return (
    <SeccionDesplegable
      titulo="Escalera del EBITDA"
      subtitulo="Cada sede sube desde su EBITDA de hoy hasta la meta de diciembre, mes a mes y según su temporada. Puedes ajustar un mes a mano."
      resumen={resumen}
      onAbrir={cargarPartidas}
    >
      <div className="px-4 pb-4 sm:px-6 sm:pb-6 space-y-3">
        {!datos.guardable && <p className="text-sm text-amber-700">Falta la tabla de metas de EBITDA: se puede mirar pero no guardar.</p>}
        {partidas === "error" && <p className="text-xs text-red-600">No pude leer el EBITDA de hoy. Escribe el punto de partida a mano.</p>}
        <div className="overflow-x-auto -mx-1">
          <table className="w-full min-w-[64rem] text-xs tabular-nums">
            <thead>
              <tr className="text-gray-500">
                <th className="text-left font-medium py-1.5 px-1">Sede</th>
                <th className="text-left font-medium py-1.5 px-1">Parte de<span className="block font-normal text-[10px] text-gray-400">EBITDA de hoy</span></th>
                <th className="text-left font-medium py-1.5 px-1">Meta dic.</th>
                <th className="py-1.5 px-1" />
                {meses.map((m) => <th key={m} className="font-medium py-1.5 px-0.5 text-center">{MESES_CORTOS[Number(m.slice(5, 7)) - 1]}</th>)}
              </tr>
            </thead>
            <tbody>
              {sedes.map((s) => {
                const f = edicion[s.businessId];
                if (!f) return null;
                const p = num(f.partida), fin = num(f.final);
                const paso = p !== null && fin !== null && Number.isFinite(p) && Number.isFinite(fin) ? pasoMensual(p, fin) : null;
                const set = (k: "partida" | "final", v: string) => setEdicion((x) => ({ ...x, [s.businessId]: { ...f, [k]: v } }));
                return (
                  <tr key={s.businessId} className="border-t border-gray-100">
                    <td className="py-2 px-1 font-semibold text-gray-900">{s.sede}</td>
                    <td className="py-2 px-1">
                      <Entrada valor={f.partida} onCambio={(v) => set("partida", v)} etiqueta={`EBITDA de hoy de ${s.sede}`} />
                    </td>
                    <td className="py-2 px-1">
                      <Entrada valor={f.final} onCambio={(v) => set("final", v)} etiqueta={`Meta de diciembre de ${s.sede}`} />
                    </td>
                    <td className="py-2 px-1">
                      <button type="button" onClick={() => repartir(s.businessId)} className="whitespace-nowrap rounded-lg border border-gray-300 px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50">
                        Repartir parejo
                      </button>
                      {paso !== null && <span className="block mt-0.5 text-[10px] text-gray-400">{puntos(paso)} por mes</span>}
                    </td>
                    {meses.map((m, i) => (
                      <td key={m} className="py-2 px-0.5">
                        <Entrada valor={f.meses[i]} deshabilitado={!editable(m)} angosta
                          onCambio={(v) => setEdicion((x) => ({ ...x, [s.businessId]: { ...f, meses: f.meses.map((y, j) => (j === i ? v : y)) } }))}
                          etiqueta={`Meta de EBITDA de ${s.sede} en ${nombreMes(m)}`} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void guardar()} disabled={cambios.length === 0 || guardando || !datos.guardable}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white disabled:opacity-40">
            {guardando && <Loader2 className="w-4 h-4 animate-spin" />}
            Guardar {cambios.length > 0 ? `${cambios.length} cambio${cambios.length === 1 ? "" : "s"}` : ""}
          </button>
          <p className="text-[11px] text-gray-500">
            «Parte de» = EBITDA de hoy: el promedio de los {partidas && partidas !== "error" ? partidas[0]?.meses.length ?? 3 : 3} últimos meses cerrados, el mismo del simulador de palancas.
            Los meses que ya terminaron no se cambian.
          </p>
          <p className="w-full text-[11px] text-gray-500">
            Las metas de 2027 siguen la temporada: los meses fuertes (como mayo y julio) piden más y los flojos (enero, junio, agosto)
            menos, sin bajar de lo logrado el año anterior. «Repartir parejo» quita la temporada de esa sede.
          </p>
        </div>
      </div>
    </SeccionDesplegable>
  );
}

function Entrada({ valor, onCambio, etiqueta, deshabilitado = false, angosta = false }: {
  valor: string; onCambio: (v: string) => void; etiqueta: string; deshabilitado?: boolean; angosta?: boolean;
}) {
  return (
    <span className="relative inline-flex items-center">
      <input type="text" inputMode="decimal" value={valor} disabled={deshabilitado} aria-label={etiqueta}
        onChange={(e) => onCambio(e.target.value)}
        className={`${angosta ? "w-14" : "w-16"} rounded-md border border-gray-300 px-1.5 py-1 pr-4 text-right text-xs tabular-nums disabled:bg-gray-50 disabled:text-gray-400`} />
      <span className="pointer-events-none absolute right-1.5 text-[10px] text-gray-400">%</span>
    </span>
  );
}
