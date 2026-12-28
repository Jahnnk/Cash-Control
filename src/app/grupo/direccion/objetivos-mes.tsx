"use client";

/**
 * Objetivos mensuales · la tarjeta de una sede en un mes y la suma de sedes (27-dic-2026, pedido de Jahnn).
 * En cinco segundos: cuánto hay que vender, cómo vamos y si se gana dinero. Lo demás vive en «Ver detalle» y
 * todo se cambia con un solo botón, «Editar» (objetivos-editar.tsx). El cálculo está en lib/objetivos-tarjeta.ts.
 */

import { useId, useState } from "react";
import { AlertTriangle, ChevronDown, Pencil } from "lucide-react";
import type { CeldaMetaVentas } from "@/app/actions/metas-empresa";
import type { EbitdaMes } from "@/app/actions/objetivos";
import type { CeldaPresupuesto } from "@/app/actions/objetivos-presupuesto";
import type { ComparacionVentas } from "@/lib/comparacion-ventas";
import { diferenciaPuntos } from "@/lib/escalera-ebitda";
import type { TonoMeta } from "@/lib/metas-avance";
import { ebitdaEsperado, TEXTO_ESTADO, type AvanceTarjeta, type EstadoTarjeta, type sumaDeSedes } from "@/lib/objetivos-tarjeta";
import { partesDeAtelier, type VentasJuntas } from "@/lib/ventas-juntas";
import { aumento, ContraRitmo, DetalleComparacion, PorcentajeMeta } from "./comparacion-ventas";
import { EditarMes } from "./objetivos-editar";
import { diaMes, nombreMes, pct1, puntos, soles, soles2 } from "./objetivos-formato";
import { ResumenPresupuestoCelda } from "./presupuesto-celda";

/** La venta contra la que se compara la meta de un mes. `contra`: en palabras, después de «que». */
export type Referencia = { etiqueta: string; contra: string; monto: number | null; esMeta: boolean; estimado: boolean };

const TEXTO_TONO: Record<TonoMeta, string> = { bien: "text-emerald-700", ojo: "text-amber-700", mal: "text-red-700", neutro: "text-gray-900" };
const TONO: Record<EstadoTarjeta, { ficha: string; barra: string }> = {
  "en-meta": { ficha: "bg-emerald-50 text-emerald-800", barra: "bg-emerald-600" },
  cerca: { ficha: "bg-amber-50 text-amber-800", barra: "bg-amber-500" },
  "por-debajo": { ficha: "bg-red-50 text-red-800", barra: "bg-red-600" },
  "por-empezar": { ficha: "bg-gray-100 text-gray-700", barra: "bg-gray-400" },
  "sin-datos": { ficha: "bg-gray-100 text-gray-700", barra: "bg-gray-400" },
  "sin-meta": { ficha: "bg-gray-100 text-gray-700", barra: "bg-gray-400" },
};
/** Los días que se nombran; el resto se cuenta. */
const DIAS_A_LA_VISTA = 6;
const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

export function SumaDeSedes({ suma, titulo }: { suma: ReturnType<typeof sumaDeSedes>; titulo: string }) {
  const casillas = [{ clave: "t", nombre: titulo, ...suma.trimestre }, ...suma.porMes.map((m) => ({ clave: m.mes, nombre: nombreMes(m.mes), ...m }))];
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm" aria-label="Suma de sedes">
      <h2 className="text-base font-semibold text-gray-900">Suma de sedes</h2>
      <p className="text-xs text-gray-600">Incluye lo que Atelier vende a las cafeterías.</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {casillas.map((c, i) => (
          <div key={c.clave} className={`min-w-0 rounded-xl px-3 py-2 ${i === 0 ? "bg-[#004C40] text-white" : "bg-gray-50 text-gray-900"}`}>
            <dt className={`text-xs ${i === 0 ? "text-white/80" : "text-gray-600"}`}>{c.nombre}</dt>
            <dd className="text-xl font-bold tabular-nums sm:text-2xl">{c.meta > 0 ? soles(c.meta) : "Sin meta"}</dd>
            {c.meta > 0 && c.sinMeta.length > 0 && <dd className={`text-[11px] ${i === 0 ? "text-white/80" : "text-gray-600"}`}>Falta la meta de {new Intl.ListFormat("es", { type: "conjunction" }).format(c.sinMeta)}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Atelier y Fonavi como la sola empresa que eran: la única comparación pareja con enero a marzo del año pasado. */
export function VentasDeLasDosJuntas({ juntas }: { juntas: VentasJuntas }) {
  const anioMeta = juntas.filas[0].mes.slice(0, 4), anioPasado = String(Number(anioMeta) - 1);
  const celda = "py-1.5 pl-2 text-right tabular-nums";
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm" aria-label="Fonavi y Atelier juntas">
      <h2 className="text-base font-semibold text-gray-900">Fonavi + Atelier juntas, con los mismos días de {anioPasado}</h2>
      {juntas.fraccion === null ? (
        <p className="mt-1 text-xs text-gray-600">Falta cargar cuánto vende Atelier a Fonavi. Con ese dato se calcula esta comparación.</p>
      ) : (
        <>
          <p className="text-xs text-gray-600">Descuenta lo que Atelier vende a Fonavi (aproximado).</p>
          <table className="mt-2 w-full max-w-2xl text-xs text-gray-900 sm:text-sm">
            <thead>
              <tr className="text-gray-600">
                <th scope="col" className="py-1.5 text-left font-medium">Mes</th>
                <th scope="col" className="py-1.5 pl-2 text-right font-medium">{anioPasado}</th>
                <th scope="col" className="py-1.5 pl-2 text-right font-medium">Meta {anioMeta}</th>
                <th scope="col" className="py-1.5 pl-2 text-right font-medium">Cambio</th>
              </tr>
            </thead>
            <tbody>
              {juntas.filas.map((f) => (
                <tr key={f.mes} className="border-t border-gray-100">
                  <th scope="row" className="py-1.5 text-left font-medium">{nombreMes(f.mes)}{f.dias && ` (${f.dias.desde} al ${f.dias.hasta})`}</th>
                  <td className={celda}>{f.antes !== null ? soles(f.antes) : "Sin dato"}</td>
                  <td className={celda}>{f.meta !== null ? soles(f.meta) : "Sin meta"}</td>
                  <td className={`${celda} font-semibold ${f.pct === null ? "text-gray-600" : f.pct >= 0 ? "text-emerald-700" : "text-red-700"}`}>{f.pct !== null ? aumento(f.pct) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

export function TarjetaMes({ c, sede, businessId, r, k, e, pres, fraccionFonavi = null, soloMirar, mesActual, onGuardado }: {
  c: CeldaMetaVentas; sede: string; businessId: number; r: Referencia; k: ComparacionVentas; e: EbitdaMes;
  pres?: CeldaPresupuesto;
  /** Qué parte de lo que vende Atelier va a Fonavi (0–1). null = sin el dato. */
  fraccionFonavi?: number | null;
  soloMirar: boolean; mesActual: string; onGuardado: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState(false);
  const id = useId();
  const a = c.avance;
  const esperado = pres ? ebitdaEsperado(c.meta, pres.lineasEbitda, e.meta) : null;
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-4 shadow-sm" aria-label={`${sede} · ${nombreMes(c.mes)} ${c.mes.slice(0, 4)}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900">{sede} · {nombreMes(c.mes)} {c.mes.slice(0, 4)}</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONO[a.estado].ficha}`}>{TEXTO_ESTADO[a.estado]}</span>
      </div>

      <p className="mt-3 text-xs text-gray-600">Meta del mes</p>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <p className="text-2xl font-bold tabular-nums text-[#004C40]">{c.meta !== null ? soles(c.meta) : "Sin meta"}</p>
        {c.meta !== null && k.tipo !== "ritmo" && <PorcentajeMeta comparacion={k} contra={r.contra} anioPasado={c.anioPasado.mes.slice(0, 4)} />}
      </div>
      {k.tipo === "ritmo" && <ContraRitmo ritmo={k} meta={c.meta} />}

      <Avance a={a} meta={c.meta} />

      <dl className="mt-3 space-y-1.5 border-t border-gray-100 pt-3 text-sm text-gray-700">
        <div className="flex items-baseline justify-between gap-2">
          <dt>Gasto presupuestado</dt>
          <dd className="font-semibold tabular-nums text-gray-900">{esperado ? soles(esperado.presupuesto) : "Pendiente"}</dd>
        </div>
        {esperado && esperado.pasado > 0 && (
          <div className="flex items-center gap-1 text-xs font-medium text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden /> Presupuesto pasado por {soles(esperado.pasado)}
          </div>
        )}
        <div>
          <dt className="font-semibold text-gray-900">EBITDA si se cumple la meta</dt>
          {esperado ? (
            <dd className={`flex flex-wrap items-baseline justify-between gap-x-2 ${TEXTO_TONO[esperado.tono]}`}>
              <b className="text-lg tabular-nums">{soles(esperado.ebitda)} ({pct1(esperado.pct)})</b>
              <span className="text-xs font-medium">{esperado.texto}</span>
            </dd>
          ) : <dd className="text-xs text-gray-600">{c.meta === null ? "Falta la meta" : "Falta el presupuesto"}</dd>}
        </div>
      </dl>

      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <button type="button" onClick={() => setAbierto((x) => !x)} aria-expanded={abierto} aria-controls={id}
          className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-[#098B5F] hover:underline">
          {abierto ? "Ocultar detalle" : "Ver detalle"}
          <ChevronDown className={`h-4 w-4 transition-transform ${abierto ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {!soloMirar && (
          <button type="button" onClick={() => setEditando(true)} aria-label={`Editar ${sede} ${nombreMes(c.mes)}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-800 hover:border-[#098B5F] hover:text-[#098B5F]">
            <Pencil className="h-3.5 w-3.5" aria-hidden /> Editar
          </button>
        )}
      </div>
      {abierto && (
        <div id={id} className="mt-3 border-t border-gray-100 pt-3">
          <Detalle c={c} businessId={businessId} r={r} k={k} e={e} pres={pres} fraccionFonavi={fraccionFonavi} gastoPermitido={esperado?.gastoPermitido ?? null} />
        </div>
      )}
      {editando && <EditarMes c={c} sede={sede} businessId={businessId} k={k} contra={r.contra} e={e} pres={pres} mesActual={mesActual}
        onCerrar={() => setEditando(false)} onGuardado={onGuardado} />}
    </article>
  );
}

/** Cómo va la venta: la barra con la marca de lo que debería ir, y cuánto falta por día. */
function Avance({ a, meta }: { a: AvanceTarjeta; meta: number | null }) {
  const sinCargar = a.faltan.length > 0 && (
    <p className="flex items-start gap-1 text-xs font-medium text-amber-800">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>Falta cargar: {a.faltan.slice(0, DIAS_A_LA_VISTA).map(diaMes).join(", ")}{a.faltan.length > DIAS_A_LA_VISTA && ` y ${dias(a.faltan.length - DIAS_A_LA_VISTA)} más`}</span>
    </p>
  );
  if (a.corte === null || meta === null || a.deberia === null) {
    return (
      <div className="mt-2 space-y-1 text-sm text-gray-700">
        {a.corte !== null && <p>Vendido: <b className="tabular-nums text-gray-900">{soles(a.vendido)}</b></p>}
        {a.estado === "por-empezar" && a.faltaPorDia !== null && (
          <p>Hay que vender <b className="tabular-nums text-gray-900">{soles(a.faltaPorDia)} por día</b> en los {dias(a.diasQuedan)} de atención</p>
        )}
        {sinCargar}
        {a.corte !== null && <p className="text-xs text-gray-600">Datos hasta el {diaMes(a.corte)}</p>}
      </div>
    );
  }
  const ancho = Math.min(100, a.pct ?? 0), marca = Math.min(100, (a.deberia / meta) * 100);
  return (
    <div className="mt-3 space-y-1 text-sm text-gray-700">
      <div className="relative h-3 rounded-full bg-gray-100" role="img" aria-label={`Vendido ${Math.round(a.pct ?? 0)}% de la meta; debería ir ${Math.round(marca)}%`}>
        <div className={`h-full rounded-full ${TONO[a.estado].barra}`} style={{ width: `${ancho}%` }} />
        <span className="absolute -inset-y-1 w-0.5 rounded bg-gray-900" style={{ left: `calc(${marca}% - 1px)` }} />
      </div>
      <p className="flex flex-wrap justify-between gap-x-3 pt-1">
        <span>Vendido: <b className="tabular-nums text-gray-900">{soles(a.vendido)}</b> ({Math.round(a.pct ?? 0)}%)</span>
        <span>Debería ir: <b className="tabular-nums text-gray-900">{soles(a.deberia)}</b></span>
      </p>
      <p>
        {a.cumplida ? <b className="text-emerald-700">Meta cumplida</b>
          : a.faltaPorDia !== null ? <>Falta vender <b className="tabular-nums text-gray-900">{soles(a.faltaPorDia)} por día</b> en {a.diasQuedan === 1 ? "el día que queda" : `los ${a.diasQuedan} días que quedan`}</>
          : <>Faltó vender <b className="tabular-nums text-gray-900">{soles(a.falta ?? 0)}</b></>}
      </p>
      {sinCargar}
      <p className="text-xs text-gray-600">Datos hasta el {diaMes(a.corte)}</p>
    </div>
  );
}

function Fila({ nombre, children }: { nombre: React.ReactNode; children: React.ReactNode }) {
  return <div className="flex items-baseline justify-between gap-2"><dt className="min-w-0">{nombre}</dt><dd className="text-right font-semibold tabular-nums text-gray-900">{children}</dd></div>;
}

/** Real y objetivo de una meta en %. El color nunca va solo: dice los puntos de diferencia. */
function RealYObjetivo({ nombre, real, meta }: { nombre: string; real: number | null; meta: number | null }) {
  const dif = diferenciaPuntos(real, meta);
  return (
    <>
      <Fila nombre={`${nombre} objetivo`}>{meta !== null ? pct1(meta) : "Sin meta"}</Fila>
      <Fila nombre={`${nombre} real`}>
        {real !== null ? pct1(real) : <span className="font-normal text-gray-600">Al cerrar el mes</span>}
        {dif !== null && <span className={`ml-1 text-[11px] ${dif >= -0.1 ? "text-emerald-700" : "text-red-700"}`}>({puntos(dif)})</span>}
      </Fila>
    </>
  );
}

function Detalle({ c, businessId, r, k, e, pres, fraccionFonavi, gastoPermitido }: {
  c: CeldaMetaVentas; businessId: number; r: Referencia; k: ComparacionVentas; e: EbitdaMes; pres?: CeldaPresupuesto; fraccionFonavi: number | null; gastoPermitido: number | null;
}) {
  const p = c.anioPasado;
  const fuente = p.todoByte ? "Byte" : "Sistema";
  // Atelier (1) y Fonavi (2) se separaron en marzo de 2026. Se explica una sola vez: si la comparación ya trae el motivo, aquí no.
  const eranUna = (businessId === 1 || businessId === 2) && p.mes < "2026-04" && k.tipo !== "sin_comparacion" && k.tipo !== "ritmo" && (r.monto === null || r.estimado) && !r.esMeta;
  const reparto = k.tipo === "ritmo";
  const partes = businessId === 1 && c.comparacion?.tipo === "ritmo" ? partesDeAtelier(c.meta, fraccionFonavi) : null;
  return (
    <div className="space-y-3 text-xs text-gray-700">
      <dl className="space-y-1">
        <Fila nombre={r.etiqueta}>{r.monto !== null ? `${r.estimado || reparto ? "≈ " : ""}${soles2(r.monto)}` : "—"}</Fila>
        {k.tipo === "ritmo" && <Fila nombre={`Ritmo real de ${k.anio}`}>{soles2(k.base)}</Fila>}
        {p.aMano && p.byte !== null && p.vendido !== null && Math.abs(p.byte - p.vendido) >= 0.005 && (
          <p className="text-amber-800">Ventas {p.mes.slice(0, 4)} corregidas a mano · {fuente}: {soles2(p.byte)}</p>
        )}
        <Fila nombre={`Meta de venta ${c.mes.slice(0, 4)}`}>{c.meta !== null ? soles2(c.meta) : "Sin meta"}</Fila>
      </dl>
      <DetalleComparacion comparacion={k} atencion={c.atencion} mes={c.mes} />
      {partes && (
        <dl className="space-y-1">
          <p className="font-semibold text-gray-900">De qué se compone la meta (aproximado)</p>
          <Fila nombre={`Venta a Fonavi (${pct1(partes.fonavi.pct)})`}>{soles(partes.fonavi.monto)}</Fila>
          <Fila nombre={`Venta a Centro y clientes B2B (${pct1(partes.resto.pct)})`}>{soles(partes.resto.monto)}</Fila>
        </dl>
      )}
      {eranUna && <p>Atelier y Fonavi eran una sola empresa{r.estimado ? ": la venta de cada una es un estimado" : ""}.</p>}
      {r.esMeta && <p>Se compara con una meta: ese periodo todavía no tiene toda su venta.</p>}
      {businessId !== 1 && c.meta !== null && c.fuente !== "escrita" && <p>Esta meta es el promedio de 3 meses que usa el bono.</p>}
      {c.metaPanel && c.mes >= "2026-12" && c.estado !== "terminado" && (
        <p>El panel de la sede reparte la meta en partes iguales: {soles2(c.metaPanel.porDia)} por día en {dias(c.metaPanel.dias)}. Aquí, «Debería ir» usa lo que se vende cada día de la semana.</p>
      )}
      <dl className="space-y-1 border-t border-gray-100 pt-2">
        <RealYObjetivo nombre="EBITDA" real={e.real} meta={e.meta} />
        {gastoPermitido !== null && <Fila nombre="Gasto permitido para llegar al objetivo">{soles2(gastoPermitido)}</Fila>}
        <RealYObjetivo nombre="Margen bruto" real={e.margenReal} meta={e.margenMeta} />
        <RealYObjetivo nombre="Utilidad neta" real={e.utilidadReal} meta={e.utilidadMeta} />
      </dl>
      <ResumenPresupuestoCelda pres={pres} businessId={businessId} mes={c.mes} />
    </div>
  );
}
