"use client";

/**
 * Sistema de Dirección → Objetivos mensuales (7-dic-2026, diseño de Jahnn con su imagen de referencia).
 *   · Cabecera: título del año y el selector de año.
 *   · Cuatro tarjetas: meta de ventas del año (vs el año anterior), meta de EBITDA de diciembre, margen bruto y
 *     utilidad neta estimados (estas dos no tienen meta: salen de los costos de hoy y de la meta de EBITDA).
 *   · «Comparar meta de ventas con»: mismo mes del año anterior, mes anterior o último trimestre. Si el mes de
 *     referencia no tiene venta todavía, se compara contra su meta y lo dice.
 *   · Pestañas de trimestre: sede por fila, mes por columna. Cada mes: venta de referencia, meta y % de aumento;
 *     EBITDA objetivo, real y la diferencia en puntos.
 *   · Al pie de cada mes, plegado: el presupuesto de «Gastos del mes» en tres grupos (fijos, variables, préstamos),
 *     gastado, saldo y alerta; se edita por categoría (presupuesto-celda.tsx, 9-dic-2026).
 *   · Ruta del EBITDA (tabla), progresión (gráfico) y notas.
 *   · Debajo, plegados: palancas, escalera del EBITDA (editar), utilidad neta y metas de venta.
 * El EBITDA objetivo NO usa el EBITDA de 2026 mes a mes: parte del acumulado de los últimos meses cerrados
 * de cada sede y sube parejo hasta diciembre (lib/escalera-ebitda.ts).
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { BarChart3, CalendarDays, Coins, Info, Loader2, Pencil, Store, Target, TrendingUp, Table2 } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SeccionDesplegable } from "@/components/productos/ui";
import { useToast } from "@/components/toast-provider";
import { guardarMetasVentasPlan } from "@/app/actions/metas-ventas-plan";
import { aumentoContra, metaDesdeAumento } from "@/lib/metas-avance";
import type { ComparacionVentas } from "@/lib/comparacion-ventas";
import { aumento, claseAumento, DetalleComparacion, PorcentajeMeta } from "./comparacion-ventas";
import { PlanDelMesPalancas } from "./plan-del-mes";
import { SeccionUtilidad } from "./metas-client";
import { getUtilidadNetaMeses, type CeldaMetaVentas, type UtilidadMeses } from "@/app/actions/metas-empresa";
import {
  getObjetivosAnio, getPartidasEscalera, guardarMetaMargenBruto, guardarMetasEbitda, guardarVentaAnioPasado,
  type EbitdaMes, type ObjetivosAnio, type PartidaEscalera,
} from "@/app/actions/objetivos";
import { diferenciaPuntos, escaleraEbitda, mesesDelAnio, pasoMensual } from "@/lib/escalera-ebitda";
import { getPresupuestoCeldas, type CeldaPresupuesto } from "@/app/actions/objetivos-presupuesto";
import { ResumenPresupuestoCelda } from "./presupuesto-celda";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1];
const corto = (mes: string) => MESES_CORTOS[Number(mes.slice(5, 7)) - 1];
const mesCorto = (mes: string) => `${corto(mes)} ${mes.slice(2, 4)}`;
const soles = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
/** Con céntimos: las cifras que se comparan. */
const soles2 = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.abs(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
const puntos = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)} pts`;
const hoyLima = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
const mesMas = (mes: string, n: number) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
};
/** Atelier (1) y Fonavi (2) se separaron en marzo 2026: antes de abril 2026 no hay venta de cada una por separado. */
const eranUnaSola = (businessId: number, mes: string) => (businessId === 1 || businessId === 2) && mes < "2026-04";

/** Colores de cada sede: la ficha de la fila y su línea en el gráfico. */
const COLOR_SEDE: Record<number, { ficha: string; icono: string; linea: string }> = {
  3: { ficha: "bg-emerald-50", icono: "text-[#004C40]", linea: "#004C40" },
  2: { ficha: "bg-orange-50", icono: "text-[#B7791F]", linea: "#C8913A" },
  1: { ficha: "bg-sky-50", icono: "text-[#2B6CB0]", linea: "#2B6CB0" },
};

type Comparar = "anio" | "mes" | "trimestre";
const COMPARAR: { id: Comparar; nombre: string; icono: typeof CalendarDays }[] = [
  { id: "anio", nombre: "Mismo mes del año anterior", icono: CalendarDays },
  { id: "mes", nombre: "Mes anterior", icono: BarChart3 },
  { id: "trimestre", nombre: "Último trimestre", icono: BarChart3 },
];

/** La venta contra la que se compara la meta de un mes. */
type Referencia = { etiqueta: string; monto: number | null; esMeta: boolean; estimado: boolean };

function referencia(datos: ObjetivosAnio, c: CeldaMetaVentas, businessId: number, modo: Comparar): Referencia {
  if (modo === "anio") {
    return { etiqueta: `Ventas ${c.anioPasado.mes.slice(0, 4)}`, monto: c.anioPasado.vendido, esMeta: false, estimado: c.anioPasado.estimado };
  }
  if (modo === "mes") {
    const m = mesMas(c.mes, -1);
    const r = datos.ventasRef[`${businessId}|${m}`];
    return { etiqueta: `${r?.esMeta ? "Meta" : "Ventas"} ${mesCorto(m)}`, monto: r?.monto ?? null, esMeta: r?.esMeta ?? false, estimado: r?.estimado ?? false };
  }
  const tres = [-3, -2, -1].map((n) => datos.ventasRef[`${businessId}|${mesMas(c.mes, n)}`]);
  const monto = tres.every((r) => r?.monto != null) ? tres.reduce((t, r) => t + (r!.monto ?? 0), 0) / 3 : null;
  return {
    etiqueta: `Prom. ${corto(mesMas(c.mes, -3))}–${corto(mesMas(c.mes, -1))}`,
    monto, esMeta: tres.some((r) => r?.esMeta), estimado: tres.some((r) => r?.estimado),
  };
}

const SIN_EBITDA: EbitdaMes = { meta: null, real: null, margenMeta: null, margenReal: null, utilidadMeta: null, utilidadReal: null, impuestosPct: null };

/** true = la sesión solo mira las metas (asistentes externos): sin lápices, palancas ni escalera editable. */
const SoloMirar = createContext(false);

export function ObjetivosClient({ soloMirar = false }: { soloMirar?: boolean }) {
  const mesActual = hoyLima().slice(0, 7);
  // Por defecto, el año del mes que viene (en diciembre ya se mira el año siguiente).
  const [anio, setAnio] = useState(() => Number(mesMas(mesActual, 1).slice(0, 4)));
  const [datos, setDatos] = useState<ObjetivosAnio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [utilidad, setUtilidad] = useState<UtilidadMeses | null | "error">(null);
  const [comparar, setComparar] = useState<Comparar>("anio");
  const [trimestre, setTrimestre] = useState<number | null>(null);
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
    getUtilidadNetaMeses(mesActual, 6).then((r) => setUtilidad(r.ok ? r.data : "error")).catch(() => setUtilidad("error"));
  }, [mesActual]);

  const actual = datos?.anio === anio ? datos : null;
  const recargar = () => { void cargar(anio); setVersion((v) => v + 1); };
  // El trimestre que se abre: el del mes que viene si cae en el año; si no, el primero.
  const proximo = mesMas(mesActual, 1);
  const qActiva = trimestre ?? (Number(proximo.slice(0, 4)) === anio ? Math.floor((Number(proximo.slice(5, 7)) - 1) / 3) + 1 : 1);

  // El presupuesto de las celdas del trimestre abierto (el mismo de «Gastos del mes»).
  const [presupuesto, setPresupuesto] = useState<Record<string, CeldaPresupuesto>>({});
  useEffect(() => {
    let vivo = true;
    const meses = [1, 2, 3].map((i) => `${anio}-${String((qActiva - 1) * 3 + i).padStart(2, "0")}`);
    getPresupuestoCeldas(meses).then((r) => { if (vivo && r.ok) setPresupuesto((p) => ({ ...p, ...r.data })); }).catch(() => {});
    return () => { vivo = false; };
  }, [anio, qActiva, version]);

  return (
    <SoloMirar.Provider value={soloMirar}>
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Target className="w-8 h-8 text-[#098B5F] mt-0.5" />
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Objetivos Mensuales {anio}</h1>
            <p className="text-sm text-gray-600">Plan de ventas y rentabilidad por trimestre, mes y sede.</p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
          <CalendarDays className="w-4 h-4 text-gray-600" />
          <span className="text-sm text-gray-600">Año</span>
          <select value={anio} onChange={(e) => { setAnio(Number(e.target.value)); setTrimestre(null); }}
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-lg font-bold text-gray-900">
            {(datos?.anios ?? [anio - 1, anio]).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      </header>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!actual && !error && <div className="h-96 rounded-2xl bg-gray-50 motion-safe:animate-pulse" aria-label="Cargando los objetivos" />}
      {actual && (
        <>
          <TarjetasDelAnio datos={actual} />
          <BarraComparar valor={comparar} onCambio={setComparar} />
          <PestanasTrimestre anio={anio} activa={qActiva} onElegir={setTrimestre} />
          <GrillaTrimestre datos={actual} q={qActiva} comparar={comparar} presupuesto={presupuesto} onVentaGuardada={recargar} />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <RutaEbitda datos={actual} />
            <ProgresionEbitda datos={actual} />
            <NotasCriterios datos={actual} comparar={comparar} />
          </div>
        </>
      )}

      {!soloMirar && <PlanDelMesPalancas key={`palancas-${version}`} onFijado={recargar} />}
      {!soloMirar && actual && <EscaleraEbitda datos={actual} onGuardado={recargar} />}
      <SeccionUtilidad utilidad={utilidad} />
    </div>
    </SoloMirar.Provider>
  );
}

function Tarjeta({ icono: Icono, titulo, valor, chip, pie }: { icono: typeof Target; titulo: string; valor: string; chip?: React.ReactNode; pie: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <Icono className="w-8 h-8 shrink-0 text-[#098B5F]" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-gray-900">{titulo}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-2xl font-bold text-[#004C40] tabular-nums">{valor}{chip}</p>
        <p className="text-xs text-gray-600">{pie}</p>
      </div>
    </div>
  );
}

function TarjetasDelAnio({ datos }: { datos: ObjetivosAnio }) {
  const r = datos.resumen;
  const sedes = datos.trimestres[0]?.sedes ?? [];
  const dic = `${datos.anio}-12`;
  const finales = sedes.map((s) => ({ sede: s.sede, meta: datos.ebitda[`${s.businessId}|${dic}`]?.meta ?? null }));
  // La meta de diciembre más repetida va grande; las demás, al pie.
  const conteo = new Map<number, string[]>();
  for (const f of finales) if (f.meta !== null) conteo.set(f.meta, [...(conteo.get(f.meta) ?? []), f.sede]);
  const principal = [...conteo.entries()].sort((a, b) => b[1].length - a[1].length || b[0] - a[0])[0];
  const otras = [...conteo.entries()].filter(([v]) => v !== principal?.[0]);
  // Margen bruto y utilidad neta: el promedio de las metas del año (todas las sedes); al pie, la meta de diciembre de cada sede.
  // Sin metas, el estimado de siempre (margen de hoy; EBITDA objetivo − impuestos de hoy).
  const promedio = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length > 0 ? v.reduce((t, x) => t + x, 0) / v.length : null; };
  const delAnio = (campo: "meta" | "margenMeta" | "utilidadMeta") => sedes.flatMap((s) => mesesDelAnio(datos.anio).map((m) => datos.ebitda[`${s.businessId}|${m}`]?.[campo] ?? null));
  const margenMeta = promedio(delAnio("margenMeta"));
  const utilidadMeta = promedio(delAnio("utilidadMeta"));
  const ebitdaProm = promedio(delAnio("meta"));
  const utilidad = utilidadMeta ?? (ebitdaProm !== null && r.impuestosPct !== null ? ebitdaProm - r.impuestosPct : null);
  const pieDic = (campo: "margenMeta" | "utilidadMeta") => {
    const xs = sedes.map((s) => ({ sede: s.sede, v: datos.ebitda[`${s.businessId}|${dic}`]?.[campo] ?? null })).filter((x) => x.v !== null);
    return xs.length > 0 ? `Dic: ${xs.map((x) => `${x.sede} ${pct1(x.v!)}`).join(" · ")}` : null;
  };
  const rango = r.baseMeses.length > 0 ? `${corto(r.baseMeses[0])}–${corto(r.baseMeses.at(-1)!)}` : "";
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <Tarjeta icono={BarChart3} titulo={`Meta de Ventas ${datos.anio}`}
        valor={r.mesesConMeta > 0 ? soles(r.ventasMeta) : "Sin metas"}
        chip={r.aumentoPct !== null && (
          <span className={`rounded-md px-1.5 py-0.5 text-sm font-semibold ${r.aumentoPct >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{aumento(r.aumentoPct)}</span>
        )}
        pie={r.mesesConMeta === 12 ? `vs. ${datos.anio - 1} (mismos meses)` : `${r.mesesConMeta} de 12 meses con meta · vs. ${datos.anio - 1} (mismos meses)`} />
      <Tarjeta icono={Coins} titulo="Meta EBITDA anual"
        valor={principal ? pct1(principal[0]) : "Sin meta"}
        pie={principal ? <>{principal[1].join(" y ")} · Diciembre {datos.anio}{otras.map(([v, ss]) => <span key={v}> · {ss.join(" y ")} {pct1(v)}</span>)}</> : "Escribe la escalera más abajo."} />
      <Tarjeta icono={Target} titulo={margenMeta !== null ? "Meta Margen Bruto" : "Margen Bruto"}
        valor={margenMeta !== null ? pct1(margenMeta) : r.margenBrutoPct !== null ? pct1(r.margenBrutoPct) : "—"}
        pie={margenMeta !== null ? <>promedio del año · {pieDic("margenMeta")}</> : `estimado: costos de hoy (${rango})`} />
      <Tarjeta icono={TrendingUp} titulo={utilidadMeta !== null ? "Meta Utilidad Neta" : "Utilidad Neta estimada"}
        valor={utilidad !== null ? pct1(utilidad) : "—"}
        pie={utilidadMeta !== null ? <>promedio del año · {pieDic("utilidadMeta")}</> : "promedio anual: meta de EBITDA − impuestos de hoy"} />
    </div>
  );
}

function BarraComparar({ valor, onCambio }: { valor: Comparar; onCambio: (c: Comparar) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-white p-2 pl-4">
      <span className="text-sm font-semibold text-gray-900">Comparar meta de ventas con:</span>
      <div className="flex flex-1 flex-wrap gap-1" role="radiogroup" aria-label="Comparar meta de ventas con">
        {COMPARAR.map(({ id, nombre, icono: Icono }) => (
          <button key={id} type="button" role="radio" aria-checked={valor === id} onClick={() => onCambio(id)}
            className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors ${valor === id ? "bg-[#004C40] text-white" : "text-gray-700 hover:bg-gray-50"}`}>
            <Icono className="w-4 h-4" />{nombre}
          </button>
        ))}
      </div>
    </div>
  );
}

function PestanasTrimestre({ anio, activa, onElegir }: { anio: number; activa: number; onElegir: (q: number) => void }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-1 rounded-2xl border border-gray-200 bg-white p-1" role="tablist" aria-label="Trimestre">
      {[1, 2, 3, 4].map((q) => {
        const a = q === activa;
        return (
          <button key={q} type="button" role="tab" aria-selected={a} onClick={() => onElegir(q)}
            className={`rounded-xl px-3 py-2 text-center transition-colors ${a ? "bg-[#004C40] text-white" : "text-gray-800 hover:bg-gray-50"}`}>
            <span className="block text-base font-bold">{q}.{q === 1 || q === 3 ? "er" : q === 2 ? "º" : "º"} Trimestre</span>
            <span className={`block text-xs ${a ? "text-white/80" : "text-gray-500"}`}>{MESES[(q - 1) * 3]} – {MESES[(q - 1) * 3 + 2]} {anio}</span>
          </button>
        );
      })}
    </div>
  );
}

function GrillaTrimestre({ datos, q, comparar, presupuesto, onVentaGuardada }: { datos: ObjetivosAnio; q: number; comparar: Comparar; presupuesto: Record<string, CeldaPresupuesto>; onVentaGuardada: () => void }) {
  const t = datos.trimestres[q - 1];
  if (!t) return null;
  return (
    <div className="overflow-x-auto -mx-1 px-1">
      <div className="grid min-w-[62rem] grid-cols-[9rem_repeat(3,minmax(0,1fr))] gap-2">
        <div className="rounded-xl bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-800">Sede</div>
        {t.meses.map((m) => (
          <div key={m} className={`rounded-xl px-3 py-2 text-center text-base font-semibold text-white ${m === datos.mesActual ? "bg-[#098B5F]" : "bg-[#004C40]"}`}>
            {nombreMes(m)} {m.slice(0, 4)}{m === datos.mesActual && <span className="ml-1 text-xs font-normal">(en curso)</span>}
          </div>
        ))}
        {t.sedes.map((s) => (
          <FilaSede key={s.businessId} s={s} datos={datos} comparar={comparar} presupuesto={presupuesto} onVentaGuardada={onVentaGuardada} />
        ))}
      </div>
    </div>
  );
}

function FilaSede({ s, datos, comparar, presupuesto, onVentaGuardada }: { s: ObjetivosAnio["trimestres"][number]["sedes"][number]; datos: ObjetivosAnio; comparar: Comparar; presupuesto: Record<string, CeldaPresupuesto>; onVentaGuardada: () => void }) {
  const color = COLOR_SEDE[s.businessId] ?? COLOR_SEDE[3];
  return (
    <>
      <div className={`flex items-center gap-2 rounded-xl px-3 py-3 ${color.ficha}`}>
        <Store className={`w-6 h-6 ${color.icono}`} />
        <span className="text-lg font-bold text-gray-900">{s.sede}</span>
      </div>
      {s.celdas.map((c) => (
        <CeldaMes key={c.mes} c={c} businessId={s.businessId} r={referencia(datos, c, s.businessId, comparar)} comparar={comparar}
          e={datos.ebitda[`${s.businessId}|${c.mes}`] ?? SIN_EBITDA}
          editable={comparar === "anio" && c.anioPasado.mes < hoyLima().slice(0, 7)} onVentaGuardada={onVentaGuardada}
          pres={presupuesto[`${s.businessId}|${c.mes}`]} />
      ))}
    </>
  );
}

/**
 * Una cifra en soles que se corrige con un clic (9-dic-2026): la venta del año pasado y la meta.
 * onGuardar devuelve null si salió bien, o el mensaje de error.
 */
function CifraEditable({ monto, texto, ayuda, debajo, quitar, onGuardar, decimales = 2, acepta = (n) => n > 0, claseTexto, vistaPrevia, etiqueta }: {
  monto: number | null; texto: string; ayuda: string; debajo?: React.ReactNode;
  /** Mientras se escribe: qué va a pasar al guardar (ej. la meta que sale del %). */
  vistaPrevia?: (n: number) => React.ReactNode;
  quitar?: { etiqueta: string; titulo: string };
  /** Decimales con que se abre la casilla (2 para soles, 1 para %). */
  decimales?: number;
  /** Qué números se pueden guardar (por defecto, mayores a cero). */
  acepta?: (n: number) => boolean;
  claseTexto?: string;
  /** Qué se está escribiendo, visible sobre la casilla (la ayuda solo sale al pasar el mouse). */
  etiqueta?: string;
  onGuardar: (monto: number | null) => Promise<boolean>;
}) {
  const soloMirar = useContext(SoloMirar);
  const [abierta, setAbierta] = useState(false);
  const [valor, setValor] = useState("");
  const [guardando, setGuardando] = useState(false);
  const guardar = async (m: number | null) => {
    setGuardando(true);
    const bien = await onGuardar(m);
    setGuardando(false);
    if (bien) setAbierta(false);
  };
  if (soloMirar) {
    return (
      <div>
        <span className={`inline-block tabular-nums ${claseTexto ?? "text-sm font-bold text-gray-900"}`}>{texto}</span>
        {debajo}
      </div>
    );
  }
  if (!abierta) {
    return (
      <div>
        <button type="button" onClick={() => { setValor(monto !== null ? monto.toFixed(decimales) : ""); setAbierta(true); }} title={ayuda}
          className={`group inline-flex items-center gap-1 whitespace-nowrap rounded tabular-nums hover:text-[#098B5F] ${claseTexto ?? "text-sm font-bold text-gray-900"}`}>
          {texto}
          <Pencil className="w-3 h-3 text-gray-300 group-hover:text-[#098B5F]" />
        </button>
        {debajo}
      </div>
    );
  }
  const num = Number(valor.replace(/,/g, "").replace(/%/g, "").replace(/−/g, "-"));
  const valido = valor.trim() !== "" && Number.isFinite(num) && acepta(num);
  return (
    <form className="space-y-1" onSubmit={(ev) => { ev.preventDefault(); if (valido) void guardar(num); }}>
      {etiqueta && <p className="text-[11px] font-medium leading-snug text-gray-700">{etiqueta}</p>}
      <input autoFocus inputMode="decimal" value={valor} onChange={(ev) => setValor(ev.target.value)} disabled={guardando}
        aria-label={ayuda}
        className="w-full rounded border border-gray-300 px-1.5 py-0.5 text-sm tabular-nums focus:border-[#098B5F] focus:outline-none" />
      {vistaPrevia && valido && <div className="text-[11px] text-gray-600 tabular-nums">{vistaPrevia(num)}</div>}
      <div className="flex flex-wrap gap-1">
        <button type="submit" disabled={!valido || guardando}
          className="rounded bg-[#004C40] px-1.5 py-0.5 text-[11px] font-semibold text-white disabled:opacity-40">
          {guardando ? "…" : "Guardar"}
        </button>
        <button type="button" onClick={() => setAbierta(false)} disabled={guardando}
          className="rounded border border-gray-200 px-1.5 py-0.5 text-[11px] text-gray-600">Cancelar</button>
        {quitar && (
          <button type="button" onClick={() => void guardar(null)} disabled={guardando}
            className="rounded border border-gray-200 px-1.5 py-0.5 text-[11px] text-gray-600" title={quitar.titulo}>
            {quitar.etiqueta}
          </button>
        )}
      </div>
    </form>
  );
}

/**
 * La venta del mismo mes del año pasado. La cifra escrita a mano manda sobre Byte; «Volver a Byte» la borra.
 * No cambia la meta: solo el % de comparación.
 */
function VentaEditable({ c, businessId, r, onGuardada }: { c: CeldaMetaVentas; businessId: number; r: Referencia; onGuardada: () => void }) {
  const { showToast } = useToast();
  const { aMano, byte } = c.anioPasado;
  const corregida = aMano && byte !== null && Math.abs(byte - (r.monto ?? 0)) >= 0.005;
  return (
    <CifraEditable monto={r.monto} texto={r.monto !== null ? `${r.estimado ? "≈ " : ""}${soles2(r.monto)}` : "—"}
      ayuda={`Venta del mes completo de ${c.anioPasado.mes.slice(0, 4)}`}
      // 27-dic-2026: aquí se escribió por error solo la venta de los días comparables (8 al 31 de enero).
      etiqueta={`Venta del mes completo de ${c.anioPasado.mes.slice(0, 4)} (${nombreMes(c.anioPasado.mes).toLowerCase()}, todos los días)`}
      vistaPrevia={byte !== null ? () => <>El sistema tiene {soles2(byte)} en el mes completo.</> : undefined}
      debajo={corregida ? <p className="text-[10px] text-amber-700 leading-snug">corregida a mano · Byte: {soles2(byte!)}</p> : undefined}
      quitar={aMano && byte !== null ? { etiqueta: "Volver a Byte", titulo: `Byte dice ${soles2(byte)}` } : undefined}
      onGuardar={async (monto) => {
        const res = await guardarVentaAnioPasado(businessId, c.anioPasado.mes, monto);
        if (!res.ok) { showToast(res.error, "error"); return false; }
        showToast(monto === null ? "Volvió a la venta de Byte." : "Venta corregida.", "success");
        onGuardada();
        return true;
      }} />
  );
}

/**
 * La meta de ventas del mes. Se guarda en la MISMA meta del bono (guardarMetasVentasPlan): la leen
 * Bonos e incentivos, el Dashboard y Metas; y el presupuesto en borrador de ese mes toma la nueva venta.
 */
function MetaEditable({ c, businessId, onGuardada }: { c: CeldaMetaVentas; businessId: number; onGuardada: () => void }) {
  const { showToast } = useToast();
  const conBono = businessId !== 1; // Atelier no tiene bono
  return (
    <CifraEditable monto={c.meta} texto={c.meta !== null ? soles2(c.meta) : "sin meta"}
      ayuda={`Clic para cambiar la meta de ${c.mes} (es la misma del bono)`}
      debajo={conBono && c.fuente !== "escrita"
        ? <p className="text-[10px] text-gray-600 leading-snug">El bono usa el promedio de 3 meses</p> : undefined}
      // El mes en curso no ofrece quitarla: el equipo ya está trabajando con esa meta.
      quitar={c.fuente === "escrita" && c.mes > hoyLima().slice(0, 7)
        ? { etiqueta: "Quitar meta", titulo: conBono ? "El bono vuelve al promedio de 3 meses" : "El mes queda sin meta" } : undefined}
      onGuardar={async (monto) => {
        const res = await guardarMetasVentasPlan([{ businessId, month: c.mes, meta: monto }]);
        if (!res.ok) { showToast(res.error, "error"); return false; }
        const extra = res.presupuestosAprobados.length > 0
          ? ` El presupuesto aprobado sigue con la venta anterior: vuelve a aprobarlo en «Gastos del mes».`
          : res.presupuestosSincronizados > 0 ? " El presupuesto en borrador ya usa esta meta." : "";
        showToast(monto === null ? "Meta quitada." : `Meta guardada: también es la meta del bono.${extra}`, "success");
        onGuardada();
        return true;
      }} />
  );
}

/**
 * El % contra la venta de referencia, editable (9-dic-2026, pedido de Jahnn): «si no quiero −12% sino −10%, que el
 * sistema calcule cuánto hay que vender». Escribe el % → la meta = referencia × (1 + %). Guarda la MISMA meta del
 * bono que MetaEditable (no hay un % guardado aparte: el % siempre sale de la meta y la venta).
 * `base` es la misma del % que se ve: si el mes tiene cierres, la venta de los mismos días.
 */
function AumentoEditable({ c, businessId, base, contra, sube, onGuardada }: { c: CeldaMetaVentas; businessId: number; base: number; contra: string; sube: number; onGuardada: () => void }) {
  const { showToast } = useToast();
  return (
    <CifraEditable monto={Math.round(sube * 10) / 10} decimales={1}
      texto={`${sube >= 0 ? "↑" : "↓"} ${aumento(sube)}`}
      claseTexto={claseAumento(sube)}
      ayuda={`Clic para escribir el % contra ${contra} y que el sistema calcule la meta de ${c.mes}`}
      acepta={(n) => metaDesdeAumento(base, n) !== null}
      vistaPrevia={(n) => <>Meta: <b className="text-gray-900">{soles2(metaDesdeAumento(base, n)!)}</b></>}
      onGuardar={async (pct) => {
        const meta = pct === null ? null : metaDesdeAumento(base, pct);
        if (meta === null) return false;
        const res = await guardarMetasVentasPlan([{ businessId, month: c.mes, meta }]);
        if (!res.ok) { showToast(res.error, "error"); return false; }
        const extra = res.presupuestosAprobados.length > 0
          ? ` El presupuesto aprobado sigue con la venta anterior: vuelve a aprobarlo en «Gastos del mes».`
          : res.presupuestosSincronizados > 0 ? " El presupuesto en borrador ya usa esta meta." : "";
        showToast(`Meta de ${c.mes} en ${soles2(meta)} (${aumento(pct!)}): también es la meta del bono.${extra}`, "success");
        onGuardada();
        return true;
      }} />
  );
}

/**
 * La meta de EBITDA del mes (%), con un clic. Guarda en metas_ebitda (guardarMetasEbitda): la misma que usan
 * la escalera, la ruta, el gráfico y las Palancas. La utilidad neta objetivo se recalcula sola (EBITDA − impuestos).
 */
function EbitdaEditable({ mes, businessId, meta, onGuardada }: { mes: string; businessId: number; meta: number | null; onGuardada: () => void }) {
  const { showToast } = useToast();
  return (
    <CifraEditable monto={meta} texto={meta !== null ? pct1(meta) : "sin meta"} decimales={1}
      acepta={(n) => n >= -50 && n <= 80}
      ayuda={`Clic para cambiar el EBITDA objetivo de ${mes} (en %, entre −50 y 80)`}
      claseTexto="rounded-md bg-emerald-50 px-1.5 text-base font-bold text-[#004C40]"
      onGuardar={async (pct) => {
        if (pct === null) return false;
        const res = await guardarMetasEbitda([{ businessId, mes, pct }]);
        if (!res.ok) { showToast(res.error, "error"); return false; }
        showToast("EBITDA objetivo guardado. La utilidad neta objetivo se recalculó.", "success");
        onGuardada();
        return true;
      }} />
  );
}

/**
 * La meta de margen bruto del mes (%), con un clic. Vive junto a la de EBITDA (metas_ebitda). No cambia el
 * EBITDA objetivo ni el presupuesto: es la meta de cuánto queda después de los costos.
 */
function MargenEditable({ mes, businessId, meta, onGuardada }: { mes: string; businessId: number; meta: number | null; onGuardada: () => void }) {
  const { showToast } = useToast();
  return (
    <div className="inline-block align-top">
      <CifraEditable monto={meta} texto={meta !== null ? pct1(meta) : "—"} decimales={1}
        acepta={(n) => n >= -50 && n <= 95}
        ayuda={`Clic para cambiar el margen bruto objetivo de ${mes} (en %, entre −50 y 95)`}
        claseTexto="text-[11px] font-bold text-gray-900"
        onGuardar={async (pct) => {
          if (pct === null) return false;
          const res = await guardarMetaMargenBruto(businessId, mes, pct);
          if (!res.ok) { showToast(res.error, "error"); return false; }
          showToast("Margen bruto objetivo guardado.", "success");
          onGuardada();
          return true;
        }} />
    </div>
  );
}

/**
 * La utilidad neta objetivo (%), con un clic. No se guarda sola: es EBITDA objetivo − impuestos de hoy de la sede.
 * Por eso, cambiarla mueve el EBITDA objetivo (= utilidad + impuestos), que es la meta que sí se guarda (una sola dueña).
 */
function UtilidadEditable({ mes, businessId, meta, impuestos, onGuardada }: { mes: string; businessId: number; meta: number | null; impuestos: number; onGuardada: () => void }) {
  const { showToast } = useToast();
  return (
    <div className="inline-block align-top">
      <CifraEditable monto={meta} texto={meta !== null ? pct1(meta) : "—"} decimales={1}
        acepta={(n) => n + impuestos >= -50 && n + impuestos <= 80}
        ayuda={`Clic para cambiar la utilidad neta objetivo de ${mes} (mueve el EBITDA objetivo: + ${pct1(impuestos)} de impuestos)`}
        claseTexto="text-[11px] font-bold text-gray-900"
        onGuardar={async (u) => {
          if (u === null) return false;
          const ebitda = Math.round((u + impuestos) * 10) / 10;
          const res = await guardarMetasEbitda([{ businessId, mes, pct: ebitda }]);
          if (!res.ok) { showToast(res.error, "error"); return false; }
          showToast(`Utilidad neta objetivo guardada. El EBITDA objetivo quedó en ${pct1(ebitda)} (utilidad + ${pct1(impuestos)} de impuestos).`, "success");
          onGuardada();
          return true;
        }} />
    </div>
  );
}

/** Un mes de una sede: arriba la venta (referencia, meta y %), abajo el EBITDA (real, objetivo y diferencia). */
function CeldaMes({ c, businessId, r, comparar, e, editable, onVentaGuardada, pres }: { c: CeldaMetaVentas; businessId: number; r: Referencia; comparar: Comparar; e: EbitdaMes; editable: boolean; onVentaGuardada: () => void; pres?: CeldaPresupuesto }) {
  const soloMirar = useContext(SoloMirar);
  // Contra el año pasado manda la comparación del servidor (mismos días si hay cierres). Contra el mes
  // anterior o el último trimestre, la de siempre.
  const k: ComparacionVentas = comparar === "anio" ? c.comparacion : { tipo: "mes", base: r.monto, pct: aumentoContra(c.meta, r.monto) };
  const base = k.tipo === "mes" || k.tipo === "mismos_dias" ? k.base : null;
  const pct = k.tipo === "mes" || k.tipo === "mismos_dias" ? k.pct : null;
  const dif = diferenciaPuntos(e.real, e.meta);
  const sinRef = r.monto === null && eranUnaSola(businessId, c.anioPasado.mes) && !r.esMeta;
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      {/* En pantallas angostas el % va en su propia línea: al lado, los montos se encimaban. */}
      <div className="grid grid-cols-2 2xl:grid-cols-[1fr_1fr_auto] items-start gap-2">
        <div className="min-w-0">
          <p className="text-[11px] text-gray-600 truncate">{r.etiqueta}</p>
          {editable ? (
            <VentaEditable c={c} businessId={businessId} r={r} onGuardada={onVentaGuardada} />
          ) : (
            <p className="text-sm font-bold text-gray-900 tabular-nums" title={r.esMeta ? "Ese mes todavía no tiene venta: se compara con su meta." : undefined}>
              {r.monto !== null ? `${r.estimado ? "≈ " : ""}${soles2(r.monto)}` : "—"}
            </p>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-gray-600">Meta {c.mes.slice(0, 4)}</p>
          {c.mes >= hoyLima().slice(0, 7) ? (
            <MetaEditable c={c} businessId={businessId} onGuardada={onVentaGuardada} />
          ) : (
            <p className="text-sm font-bold text-gray-900 tabular-nums">{c.meta !== null ? soles2(c.meta) : "sin meta"}</p>
          )}
        </div>
        {c.meta !== null ? (
          <PorcentajeMeta comparacion={k} editable={base !== null && pct !== null && c.mes >= hoyLima().slice(0, 7)
            ? <AumentoEditable c={c} businessId={businessId} base={base} contra={k.tipo === "mismos_dias" ? `los mismos días de ${c.anioPasado.mes.slice(0, 4)}` : r.etiqueta.toLowerCase()} sube={pct} onGuardada={onVentaGuardada} />
            : undefined} />
        ) : <span />}
      </div>
      <DetalleComparacion comparacion={k} atencion={c.atencion} mes={c.mes} />
      {k.tipo !== "sin_comparacion" && (r.esMeta || r.estimado || sinRef) && (
        <p className="mt-0.5 text-[10px] text-gray-400 leading-snug">
          {sinRef ? "Atelier y Fonavi eran una sola empresa." : r.esMeta ? "vs meta: ese mes aún no tiene venta." : "≈ estimado: Atelier y Fonavi eran una sola empresa."}
        </p>
      )}
      {c.estado !== "futuro" && c.meta !== null && (
        <p className="mt-1 text-[11px] text-gray-600 tabular-nums">
          Vendido: <b className="text-gray-900">{soles(c.vendido)}</b>{c.pct !== null && <> · {Math.round(c.pct)}% de la meta</>}
        </p>
      )}
      <div className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2 border-t border-gray-100 pt-2">
        <div>
          <p className="text-[11px] text-gray-600">EBITDA real</p>
          <p className="text-sm font-bold text-gray-900 tabular-nums" title={e.real === null ? "Se llena cuando el mes cierra con el Excel." : undefined}>
            {e.real !== null ? pct1(e.real) : "—"}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-gray-600">EBITDA objetivo</p>
          {c.mes >= hoyLima().slice(0, 7) ? (
            <EbitdaEditable mes={c.mes} businessId={businessId} meta={e.meta} onGuardada={onVentaGuardada} />
          ) : (
            <p className="inline-block rounded-md bg-emerald-50 px-1.5 text-base font-bold text-[#004C40] tabular-nums">{e.meta !== null ? pct1(e.meta) : "sin meta"}</p>
          )}
        </div>
        {dif !== null ? (
          <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${dif >= -0.1 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`} title="Real − objetivo">
            {puntos(dif)}
          </span>
        ) : <span />}
      </div>
      {(e.margenMeta !== null || e.utilidadMeta !== null) && (
        <div className="mt-1.5 space-y-0.5 text-[11px] text-gray-600 tabular-nums">
          <LineaMeta nombre="Margen bruto" real={e.margenReal} meta={e.margenMeta}
            editar={c.mes >= hoyLima().slice(0, 7) && e.meta !== null
              ? <MargenEditable mes={c.mes} businessId={businessId} meta={e.margenMeta} onGuardada={onVentaGuardada} /> : undefined} />
          <LineaMeta nombre="Utilidad neta" real={e.utilidadReal} meta={e.utilidadMeta}
            editar={c.mes >= hoyLima().slice(0, 7) && e.meta !== null && e.impuestosPct !== null
              ? <UtilidadEditable mes={c.mes} businessId={businessId} meta={e.utilidadMeta} impuestos={e.impuestosPct} onGuardada={onVentaGuardada} /> : undefined} />
        </div>
      )}
      <ResumenPresupuestoCelda pres={pres} businessId={businessId} mes={c.mes} onGuardado={onVentaGuardada} soloMirar={soloMirar} />
    </div>
  );
}

/** Una línea corta: «Margen bruto  real · objetivo». El real sale en verde si llega al objetivo y en rojo si no. */
function LineaMeta({ nombre, real, meta, editar }: { nombre: string; real: number | null; meta: number | null; editar?: React.ReactNode }) {
  const llega = real !== null && meta !== null ? real >= meta - 0.1 : null;
  return (
    <div className="flex justify-between gap-2">
      <span>{nombre}</span>
      <div className="text-right">
        {real !== null && <b className={llega === false ? "text-red-700" : "text-emerald-700"}>{pct1(real)}</b>}
        {real !== null && " · "}obj. {editar ?? <b className="text-gray-900">{meta !== null ? pct1(meta) : "—"}</b>}
      </div>
    </div>
  );
}

function Caja({ icono: Icono, titulo, children }: { icono: typeof Target; titulo: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm min-w-0">
      <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900"><Icono className="w-5 h-5 text-[#004C40]" />{titulo}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function RutaEbitda({ datos }: { datos: ObjetivosAnio }) {
  const sedes = datos.trimestres[0]?.sedes ?? [];
  const meses = mesesDelAnio(datos.anio);
  return (
    <Caja icono={Table2} titulo={`Ruta del EBITDA objetivo ${datos.anio} (por sede)`}>
      <table className="w-full text-xs tabular-nums">
        <thead>
          <tr className="bg-gray-50 text-gray-700">
            <th className="py-1.5 px-2 text-left font-semibold">Mes</th>
            {sedes.map((s) => <th key={s.businessId} className={`py-1.5 px-2 text-center font-semibold ${COLOR_SEDE[s.businessId]?.ficha ?? ""}`}>{s.sede}</th>)}
          </tr>
        </thead>
        <tbody>
          {meses.map((m, i) => {
            const ultimo = i === meses.length - 1;
            return (
              <tr key={m} className={ultimo ? "bg-emerald-50 font-bold text-[#004C40]" : "border-t border-gray-100"}>
                <td className="py-1 px-2">{corto(m)}</td>
                {sedes.map((s) => {
                  const e = datos.ebitda[`${s.businessId}|${m}`] ?? SIN_EBITDA;
                  return (
                    <td key={s.businessId} className="py-1 px-2 text-center" title={e.real !== null ? `Real: ${pct1(e.real)}` : undefined}>
                      {e.meta !== null ? pct1(e.meta) : "—"}
                      {e.real !== null && <span className={`ml-1 text-[10px] ${e.meta !== null && e.real < e.meta - 0.1 ? "text-red-600" : "text-emerald-700"}`}>({pct1(e.real)})</span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-gray-500">Entre paréntesis: el EBITDA real, cuando el mes ya cerró.</p>
    </Caja>
  );
}

function ProgresionEbitda({ datos }: { datos: ObjetivosAnio }) {
  const sedes = datos.trimestres[0]?.sedes ?? [];
  const meses = mesesDelAnio(datos.anio);
  const filas = meses.map((m) => ({
    mes: corto(m),
    ...Object.fromEntries(sedes.map((s) => [s.sede, datos.ebitda[`${s.businessId}|${m}`]?.meta ?? null])),
  }));
  const valores = filas.flatMap((f) => sedes.map((s) => (f as Record<string, number | null | string>)[s.sede])).filter((v): v is number => typeof v === "number");
  const min = valores.length ? Math.floor(Math.min(...valores, 0) / 5) * 5 : 0;
  const max = valores.length ? Math.ceil(Math.max(...valores) / 5) * 5 : 30;
  return (
    <Caja icono={TrendingUp} titulo="Progresión del EBITDA objetivo">
      <div className="h-72" role="img" aria-label="Gráfico: meta de EBITDA de cada sede, mes a mes">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={filas} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="#e5e7eb" vertical={false} />
            <XAxis dataKey="mes" tick={{ fontSize: 11, fill: "#6b7280" }} tickLine={false} axisLine={{ stroke: "#e5e7eb" }} />
            <YAxis domain={[min, max]} tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 11, fill: "#6b7280" }} tickLine={false} axisLine={false} />
            <Tooltip formatter={(v) => (typeof v === "number" ? pct1(v) : "—")} />
            {sedes.map((s) => (
              <Line key={s.businessId} type="linear" dataKey={s.sede} stroke={COLOR_SEDE[s.businessId]?.linea ?? "#004C40"} strokeWidth={2.5}
                dot={{ r: 3, fill: "#fff", strokeWidth: 2 }} connectNulls isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex flex-wrap justify-center gap-4 text-xs text-gray-700">
        {sedes.map((s) => {
          const fin = datos.ebitda[`${s.businessId}|${meses[11]}`]?.meta ?? null;
          return (
            <span key={s.businessId} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-5 rounded" style={{ background: COLOR_SEDE[s.businessId]?.linea }} />
              {s.sede}{fin !== null && <b className="tabular-nums">· {pct1(fin)} en dic.</b>}
            </span>
          );
        })}
      </div>
    </Caja>
  );
}

function NotasCriterios({ datos, comparar }: { datos: ObjetivosAnio; comparar: Comparar }) {
  const texto: Record<Comparar, string> = {
    anio: "Ventas: se compara con el mismo mes del año anterior. Considera la estacionalidad del negocio. Si la sede cierra unos días, se comparan los mismos días.",
    mes: "Ventas: se compara con el mes anterior. Si ese mes todavía no tiene venta, con su meta.",
    trimestre: "Ventas: se compara con el promedio de los tres meses anteriores. Si alguno no tiene venta, entra su meta.",
  };
  const rango = datos.resumen.baseMeses.length > 0 ? `${corto(datos.resumen.baseMeses[0])}–${corto(datos.resumen.baseMeses.at(-1)!)}` : "los últimos meses";
  return (
    <Caja icono={Info} titulo="Notas y criterios">
      <ul className="space-y-3 text-xs text-gray-700 leading-relaxed">
        <li className="rounded-xl bg-emerald-50 p-3"><b className="block text-gray-900">Ventas</b>{texto[comparar]}</li>
        <li><b className="block text-gray-900">EBITDA objetivo</b>
          Parte del EBITDA acumulado de los 3 últimos meses cerrados de cada sede y sube lo mismo cada mes hasta diciembre. No usa el EBITDA de cada mes del año anterior.</li>
        <li><b className="block text-gray-900">EBITDA real y diferencia</b>
          Se llena cuando el mes cierra con el Excel. Diferencia = real − objetivo, en puntos.</li>
        <li><b className="block text-gray-900">Margen bruto y utilidad neta</b>
          Estimados, sin meta propia: margen con los costos de {rango}; utilidad = meta de EBITDA − impuestos de hoy.</li>
      </ul>
    </Caja>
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
      subtitulo="Cada sede parte de su EBITDA acumulado de hoy y sube lo mismo cada mes hasta la meta de diciembre. Puedes ajustar un mes a mano."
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
