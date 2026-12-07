"use client";

/**
 * Sistema de Dirección → Plan del mes (antes «Metas», 6-dic-2026). Una pregunta: ¿cada sede va bien?
 *   0. Plan del mes · palancas (7-dic-2026, plegado): cuánto vender o recortar para subir X puntos de EBITDA.
 *   1. Ventas contra la meta del trimestre, mes por mes y día a día (abierta).
 *   2. Utilidad neta de cada sede, mes a mes: un número por celda (plegada, con resumen).
 *   3. La única puerta para escribir las metas (plegada). También mandan en el bono y el Dashboard.
 * Fases siguientes (pedido de Jahnn): EBITDA, margen bruto y utilidad neta con su meta.
 */

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SeccionDesplegable } from "@/components/productos/ui";
import { MetasVentasPlan } from "@/app/grupo/incentivos/metas-ventas-plan";
import { PlanDelMesPalancas } from "./plan-del-mes";
import {
  getMetasTrimestre, getUtilidadNetaMeses,
  type MetasTrimestre, type CeldaMetaVentas, type UtilidadMeses, type CeldaUtilidad,
} from "@/app/actions/metas-empresa";
import { trimestreDe, trimestreMas, type TonoMeta } from "@/lib/metas-avance";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1];
const mesCorto = (mes: string) => `${MESES_CORTOS[Number(mes.slice(5, 7)) - 1]} ${mes.slice(2, 4)}`;
const soles = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
const pct = (n: number | null) => (n === null ? "—" : `${n < 0 ? "−" : ""}${Math.abs(Math.round(n))}%`);
/** «+14.87%»: el aumento de la meta contra el mismo mes del año pasado, con dos decimales. */
const aumento = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}%`;
/** Atelier (1) y Fonavi (2) se separaron en marzo 2026: antes de abril 2026 no hay venta de cada una por separado. */
const sinVentaPorqueJuntas = (businessId: number, mes: string) => (businessId === 1 || businessId === 2) && mes < "2026-04";
const fecha = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const hoyLima = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });

function nombreTrimestre(t: string, meses: string[]): string {
  return `${MESES_CORTOS[Number(meses[0].slice(5, 7)) - 1]}–${MESES_CORTOS[Number(meses[2].slice(5, 7)) - 1]} ${t.slice(0, 4)}`;
}

const TONO: Record<TonoMeta, { texto: string; barra: string; chip: string; palabra: string }> = {
  bien: { texto: "text-emerald-700", barra: "bg-emerald-600", chip: "bg-emerald-50 text-emerald-700", palabra: "Al ritmo" },
  ojo: { texto: "text-amber-700", barra: "bg-amber-500", chip: "bg-amber-50 text-amber-700", palabra: "Un poco atrás" },
  mal: { texto: "text-red-700", barra: "bg-red-500", chip: "bg-red-50 text-red-700", palabra: "Atrás" },
  neutro: { texto: "text-gray-700", barra: "bg-primary", chip: "bg-gray-100 text-gray-600", palabra: "" },
};

export function MetasClient() {
  const [trimestre, setTrimestre] = useState(() => trimestreDe(hoyLima().slice(0, 7)));
  const [datos, setDatos] = useState<MetasTrimestre | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [utilidad, setUtilidad] = useState<UtilidadMeses | null | "error">(null);

  const cargar = useCallback(async (t: string) => {
    setError(null);
    const r = await getMetasTrimestre(t);
    if (r.ok) setDatos(r.data); else setError(r.error);
  }, []);

  useEffect(() => {
    let vivo = true;
    getMetasTrimestre(trimestre).then((r) => {
      if (!vivo) return;
      if (r.ok) { setDatos(r.data); setError(null); } else setError(r.error);
    });
    return () => { vivo = false; };
  }, [trimestre]);

  useEffect(() => {
    getUtilidadNetaMeses(hoyLima().slice(0, 7), 6).then((r) => setUtilidad(r.ok ? r.data : "error")).catch(() => setUtilidad("error"));
  }, []);

  const actual = datos?.trimestre === trimestre ? datos : null;

  return (
    <div className="space-y-4">
      <PlanDelMesPalancas onFijado={() => void cargar(trimestre)} />

      <section className="bg-white rounded-2xl border border-gray-200/80 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-gray-900">Ventas contra la meta</h2>
            <p className="text-xs text-gray-500 mt-1">Venta oficial de Byte, la misma del bono. Se actualiza cada día que se carga la venta.</p>
          </div>
          <div className="inline-flex items-center gap-1 rounded-xl bg-gray-100 p-1">
            <button type="button" aria-label="Trimestre anterior" onClick={() => setTrimestre((t) => trimestreMas(t, -1))}
              className="p-1.5 rounded-lg text-gray-600 hover:bg-white"><ChevronLeft className="w-4 h-4" /></button>
            <span className="px-2 text-sm font-medium text-gray-900 tabular-nums min-w-28 text-center">
              {actual ? nombreTrimestre(trimestre, actual.meses) : `T${trimestre.slice(5)} ${trimestre.slice(0, 4)}`}
            </span>
            <button type="button" aria-label="Trimestre siguiente" onClick={() => setTrimestre((t) => trimestreMas(t, 1))}
              className="p-1.5 rounded-lg text-gray-600 hover:bg-white"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>

        {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
        {!actual && !error && <div className="mt-4 h-48 rounded-xl bg-gray-50 motion-safe:animate-pulse" aria-label="Cargando las metas" />}
        {actual && (
          <div className="mt-4 space-y-3">
            {actual.sedes.map((s) => <TarjetaSede key={s.businessId} sede={s} />)}
            <SumaSedes datos={actual} />
          </div>
        )}
      </section>

      <SeccionUtilidad utilidad={utilidad} />

      <MetasVentasPlan onGuardado={() => void cargar(trimestre)} />
    </div>
  );
}

export function TarjetaSede({ sede }: { sede: MetasTrimestre["sedes"][number] }) {
  const t = sede.total;
  return (
    <article className="rounded-xl border border-gray-200 p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold text-gray-900">{sede.sede}</h3>
        <p className="text-xs text-gray-600 tabular-nums">
          Trimestre: <b className="text-gray-900">{soles(t.vendido)}</b>{t.meta !== null ? <> de {soles(t.meta)} · <b>{pct(t.pct)}</b></> : " · falta la meta de algún mes"}
        </p>
      </div>
      {t.aumentoPct !== null && t.anioPasado !== null && (
        <p className="mt-0.5 text-[11px] text-gray-500 tabular-nums">
          La meta del trimestre es <b className="text-gray-800">{aumento(t.aumentoPct)}</b> contra el mismo trimestre del año pasado ({t.anioPasadoEstimado ? "≈ " : ""}{soles(t.anioPasado)}{t.anioPasadoEstimado ? ", estimado" : ""}).
        </p>
      )}
      {t.meta !== null && <Barra valor={t.vendido} meta={t.meta} clase="bg-primary" className="mt-2" />}
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
        {sede.celdas.map((c) => <CeldaMes key={c.mes} c={c} businessId={sede.businessId} />)}
      </div>
    </article>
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

function CeldaMes({ c, businessId }: { c: CeldaMetaVentas; businessId: number }) {
  const tono = TONO[c.tono];
  const enCurso = c.estado === "en_curso";
  return (
    <div className={`rounded-lg p-2.5 ${enCurso ? "bg-primary/5 ring-1 ring-primary/30" : "bg-gray-50"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-gray-800">{nombreMes(c.mes)}</span>
        {c.estado === "futuro"
          ? <span className="text-[10px] uppercase text-gray-400">Por empezar</span>
          : c.tono !== "neutro" && <span className={`text-[10px] font-semibold rounded-full px-1.5 py-0.5 ${tono.chip}`}>{enCurso ? tono.palabra : c.tono === "bien" ? "Cumplida" : "No llegó"}</span>}
      </div>
      <p className="mt-1 text-xs text-gray-500 tabular-nums">
        Meta: {c.meta !== null ? <b className="text-gray-800">{soles(c.meta)}</b> : "sin meta"}
        {c.meta !== null && c.fuente === "presupuesto" && <span className="text-gray-400"> (presupuesto)</span>}
      </p>
      <ContraAnioPasado c={c} businessId={businessId} />
      {c.estado !== "futuro" && (
        <>
          <p className="text-xs text-gray-500 tabular-nums">
            Vendido: <b className={tono.texto}>{soles(c.vendido)}</b>{c.pct !== null && <> · {pct(c.pct)}</>}
            {enCurso && c.hasta && <span className="text-gray-400"> · hasta el {fecha(c.hasta)}</span>}
          </p>
          {c.meta !== null && <Barra valor={c.vendido} meta={c.meta} clase={tono.barra} marca={enCurso ? c.esperadoHoy : null} className="mt-1.5" />}
        </>
      )}
      {enCurso && c.meta !== null && (
        <div className="mt-2 space-y-0.5 text-[11px] text-gray-600 leading-snug">
          {c.esperadoHoy !== null && c.esperadoHoy > 0 && <p>A la fecha tocaba {soles(c.esperadoHoy)} (la rayita).</p>}
          {c.necesitaPorDia !== null && c.falta !== null && c.falta > 0 && (
            <p>Para llegar: <b className="text-gray-900">{soles(c.necesitaPorDia)} por día</b> en los {c.diasRestantes} días que quedan.</p>
          )}
          {c.falta === 0 && <p className="text-emerald-700 font-medium">Meta cumplida.</p>}
          {c.proyeccion !== null && <p>Al ritmo de hoy cierra en {soles(c.proyeccion)}.</p>}
        </div>
      )}
    </div>
  );
}

/** «+14.87% vs Feb 26 (S/ 31,600)»: cuánto sube la meta contra lo vendido el mismo mes del año pasado. */
function ContraAnioPasado({ c, businessId }: { c: CeldaMetaVentas; businessId: number }) {
  if (c.meta === null) return null;
  const antes = mesCorto(c.anioPasado.mes);
  if (c.aumentoPct === null || c.anioPasado.vendido === null) {
    return (
      <p className="text-[11px] text-gray-400 leading-snug">
        {sinVentaPorqueJuntas(businessId, c.anioPasado.mes)
          ? `${antes}: Atelier y Fonavi eran una sola empresa, sin venta separada para comparar.`
          : `Sin venta de ${antes} para comparar.`}
      </p>
    );
  }
  return (
    <p className="text-xs text-gray-500 tabular-nums" title={c.anioPasado.nota ?? undefined}>
      <b className={c.aumentoPct >= 0 ? "text-emerald-700" : "text-red-700"}>{aumento(c.aumentoPct)}</b> vs {antes} ({c.anioPasado.estimado ? "≈ " : ""}{soles(c.anioPasado.vendido)})
      {c.anioPasado.estimado && sinVentaPorqueJuntas(businessId, c.anioPasado.mes) && (
        <span className="block text-[11px] text-gray-400 leading-snug">Estimado: Atelier y Fonavi eran una sola empresa; se repartió su venta.</span>
      )}
    </p>
  );
}

export function SumaSedes({ datos }: { datos: MetasTrimestre }) {
  const meta = datos.sedes.every((s) => s.total.meta !== null) ? datos.sedes.reduce((t, s) => t + (s.total.meta ?? 0), 0) : null;
  const vendido = datos.sedes.reduce((t, s) => t + s.total.vendido, 0);
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2.5 text-xs text-gray-600">
      <p className="tabular-nums">
        <b className="text-gray-900">Suma de las 3 sedes:</b> {soles(vendido)}{meta !== null && <> de {soles(meta)} · <b>{pct((vendido / meta) * 100)}</b></>}
      </p>
      <p className="mt-0.5 text-[11px] text-gray-500">
        Lo que Atelier le vende a Fonavi y Centro cuenta dos veces: en Atelier y otra vez cuando la cafetería lo revende. Por eso es la suma de las sedes, no la venta del grupo.
      </p>
    </div>
  );
}

export function SeccionUtilidad({ utilidad }: { utilidad: UtilidadMeses | null | "error" }) {
  const datos = utilidad && utilidad !== "error" ? utilidad : null;
  // Resumen con la sección cerrada: el último mes que tiene cifra en las tres sedes.
  let resumen: React.ReactNode = <span className="text-xs text-gray-400">Cargando…</span>;
  if (utilidad === "error") resumen = <span className="text-xs text-red-600">No se pudo leer la utilidad.</span>;
  if (datos) {
    const i = [...datos.meses.keys()].reverse().find((k) => datos.sedes.every((s) => s.celdas[k].utilidad !== null));
    resumen = i === undefined
      ? <span className="text-xs text-gray-500">Todavía no hay un mes con cifra en las tres sedes.</span>
      : (
        <span className="text-xs text-gray-600 tabular-nums">
          {nombreMes(datos.meses[i])}{datos.sedes.some((s) => s.celdas[i].provisional) ? " (sin cerrar)" : ""}:{" "}
          {datos.sedes.map((s, j) => (
            <span key={s.sede}>{j > 0 && " · "}{s.sede} <b className={(s.celdas[i].utilidad ?? 0) < 0 ? "text-red-700" : "text-gray-900"}>{soles(s.celdas[i].utilidad ?? 0)}</b></span>
          ))}
        </span>
      );
  }
  return (
    <SeccionDesplegable
      titulo="Utilidad neta mes a mes"
      subtitulo="Lo que deja cada sede después de pagar todo: ventas − costos − gastos − impuestos."
      resumen={resumen}
    >
      {!datos ? (
        utilidad === "error" ? <p className="text-sm text-red-600">No se pudo leer la utilidad.</p> : <div className="h-32 rounded-xl bg-gray-50 motion-safe:animate-pulse" />
      ) : (
        <>
          <div className="overflow-x-auto -mx-1">
            <table className="w-full min-w-[36rem] text-sm tabular-nums">
              <thead>
                <tr className="text-xs text-gray-500">
                  <th className="text-left font-medium py-2 px-1">Sede</th>
                  {datos.meses.map((m) => <th key={m} className="text-right font-medium py-2 px-1">{mesCorto(m)}</th>)}
                </tr>
              </thead>
              <tbody>
                {datos.sedes.map((s) => (
                  <tr key={s.sede} className="border-t border-gray-100">
                    <td className="py-2 px-1 font-medium text-gray-900">{s.sede}</td>
                    {s.celdas.map((c, i) => <CeldaU key={i} c={c} />)}
                  </tr>
                ))}
                <tr className="border-t-2 border-gray-200 bg-gray-50/60">
                  <td className="py-2 px-1 font-semibold text-gray-900">Grupo</td>
                  {datos.grupo.map((c, i) => <CeldaU key={i} c={c} negrita />)}
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-3 space-y-1 text-[11px] text-gray-500">
            <p>Debajo de cada monto: el % de lo vendido que se queda como utilidad. En rojo: la sede perdió plata ese mes.</p>
            <p>* Mes sin cerrar en el Excel: la cifra todavía puede cambiar. «—» = faltan datos (pasa el mouse para ver qué falta).</p>
            <p>En el sistema esta cifra también se llama «Ganancia real». No incluye cuotas de deudas, inversión ni ahorro: eso sale de la caja, no de la utilidad.</p>
          </div>
        </>
      )}
    </SeccionDesplegable>
  );
}

function CeldaU({ c, negrita = false }: { c: CeldaUtilidad; negrita?: boolean }) {
  if (c.utilidad === null) {
    return <td className="py-2 px-1 text-right text-gray-300" title={c.sinCifraPorque ?? undefined}>—</td>;
  }
  const negativa = c.utilidad < 0;
  return (
    <td className="py-2 px-1 text-right align-top">
      <span className={`${negrita ? "font-semibold" : "font-medium"} ${negativa ? "text-red-700" : "text-gray-900"}`}>{soles(c.utilidad)}{c.provisional && "*"}</span>
      <span className={`block text-[11px] ${negativa ? "text-red-600" : "text-gray-500"}`}>{pct(c.pct)}</span>
    </td>
  );
}
