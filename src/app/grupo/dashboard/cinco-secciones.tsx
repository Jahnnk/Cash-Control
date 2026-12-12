"use client";

/**
 * Grupo → Resumen en cuatro secciones (esquema de Jahnn, 30-oct-2026; el 1-nov-2026 sacó la 5, «Alertas gerenciales», que sigue calculada en lib/dashboard-cinco.ts):
 *   1. Ventas por sede (Byte) · 2. Movimiento de dinero (Excel) · 3. Egresos en 4 familias · 4. EBITDA.
 * Una sede a la vez (el selector de arriba o tocando su tarjeta en la sección 1) o el Grupo entero.
 * Los números: lib/dashboard-cinco.ts (sobre las seis cifras) y lib/cada-100.ts (el EBITDA; estimado si el mes está abierto).
 * Todos los porcentajes son «de lo vendido»: así se comparan de frente con las metas del 33-33-33.
 */

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BarChart3, ChevronDown, ChevronLeft, ChevronRight, Gauge, Package,
} from "lucide-react";
import type { SeisCifras } from "@/app/actions/seis-cifras";
import type { EntroPor } from "@/lib/seis-cifras";
import { alcanceDe, textoCortes } from "@/lib/dashboard-cinco";
import type { Cada100, Cada100Mes, Tono } from "@/lib/cada-100";
import { ETIQUETA_TERMOMETRO } from "@/lib/regla-33";
import { Delta } from "./executive-hero";
import { CadaCien } from "./cada-100";
import { CambiosVentaDiaria } from "./cambios-venta-diaria";
import { EgresosCuerpo, useEgresosPorTipo } from "./egresos-seccion";
import { vistaEgresos } from "@/lib/dashboard-egresos";
import type { EgresosPorTipo } from "@/lib/egresos-por-tipo";
import { FlujoDeCaja } from "./flujo-de-caja";
import { FondosMutuos } from "./fondos-mutuos";
import { PrestamosEntreSedes } from "./prestamos-entre-sedes";
import { ProfitFirst } from "./profit-first";
import { PuntoEquilibrio } from "./punto-equilibrio";
import dynamic from "next/dynamic";
import { GRUPO } from "@/lib/palancas";
import { cajaDe } from "@/lib/tablero";
// Se carga recién al abrir el bloque: así el Dashboard no arrastra el simulador (ni sus consultas) al inicio.
const DondeSeVaDeSede = dynamic(() => import("@/components/presupuesto/donde-se-va").then((m) => m.DondeSeVaDeSede), { ssr: false });
import type { FlujoCaja } from "@/app/actions/flujo-caja";
import { armarSerie, sumarSedes, ahorroNuevo, type PuntoFlujo } from "@/lib/flujo-caja";

const soles = (n: number) => `S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
const solesConSigno = (n: number) => `${n < 0 ? "−" : ""}${soles(n)}`;
const entero = (n: number) => `${n < 0 ? "−" : ""}${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
const pct1 = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("es-PE", { maximumFractionDigits: 1 })}%`);

const TEXTO: Record<Tono, string> = { bien: "text-emerald-700", ojo: "text-amber-700", mal: "text-red-700", neutro: "text-gray-900" };

/** Lo que muestra la sección 1 para el grupo o la sede elegida. */
export type VentasAlcance = {
  ventas: number;
  /** Hasta qué día llegan las ventas, dicho para la pantalla: «hasta el 29/10» o «hasta el 24/10 (Atelier) y el 29/10 (Fonavi, Centro)». */
  hastaTexto: string | null;
  deltaPct: number | null;
  meta: number | null;
  proyeccion: number | null;
  dia: number;
  diasDelMes: number;
  equilibrio: { texto: string; detalle: string; tono: Tono };
};

export type TarjetaVentas = {
  businessId: number;
  nombre: string;
  ventas: number;
  /** % de las ventas de las 3 sedes. */
  pctGrupo: number | null;
  /** El EBITDA de la sede (de cada 100 vendidos) y si es una estimación. */
  ebitdaPct: number | null;
  ebitdaTono: Tono | null;
  ebitdaEstimado: boolean;
  /** «Faltan 5 días de ventas · llegan al 24/10». */
  aviso: string | null;
};

export type CincoProps = {
  cifras: SeisCifras | null;
  cada: Cada100Mes | null;
  /** null = el grupo. */
  sede: number | null;
  onSede: (id: number | null) => void;
  enCurso: boolean;
  periodo: string;
  /** YYYY-MM del mes que se mira (para el historial de cambios de la venta diaria). */
  mes: string;
  ventas: VentasAlcance;
  tarjetas: TarjetaVentas[];
  /** El dinero de hoy en banco y caja del grupo o de la sede (null = no se conoce). */
  saldo: number | null;
  /** A dónde lleva «Ver cómo cuadra con el Excel» (la conciliación en Reportes). */
  cajaHref: string;
  /** El flujo de caja de los últimos meses (cuelga de la sección 2); null = no se pudo leer. */
  flujo?: FlujoCaja | null;
  /** La sección que se abre al entrar (si la dirección no trae ?vista=). Las pruebas la usan para dibujar cada una. */
  abierta?: NumSeccion;
};

/** Una sección a la vez (pedido de Jahnn, 17-nov-2026: «hay que scrollear mucho»). La elegida va en ?vista= de la dirección. */
export type NumSeccion = 1 | 2 | 3 | 4;
const VISTAS: Record<NumSeccion, string> = { 1: "ventas", 2: "dinero", 3: "egresos", 4: "ebitda" };
const NOMBRE_SECCION: Record<NumSeccion, string> = { 1: "Ventas", 2: "Dinero", 3: "Egresos", 4: "EBITDA" };
const deVista = (v: string | null): NumSeccion | null => {
  const n = (Object.keys(VISTAS) as unknown as NumSeccion[]).map(Number).find((k) => VISTAS[k as NumSeccion] === v);
  return n ? (n as NumSeccion) : null;
};

type Ficha = { n: NumSeccion; cifra: string; tono: string; nota: string; icono: ReactNode };

/** La franja: las cuatro cifras clave a la vista; tocar una abre su sección debajo. */
function Franja({ fichas, abierta, onAbrir }: { fichas: Ficha[]; abierta: NumSeccion; onAbrir: (n: NumSeccion) => void }) {
  return (
    <nav aria-label="Secciones del resumen" className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      {fichas.map((f) => {
        const activa = f.n === abierta;
        return (
          <button key={f.n} type="button" onClick={() => onAbrir(f.n)} aria-pressed={activa} aria-controls={`seccion-${f.n}`}
            className={`min-w-0 rounded-2xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary sm:p-4 ${activa ? "border-primary bg-white ring-1 ring-primary" : "border-gray-200 bg-white/70 hover:border-gray-400 hover:bg-white"}`}>
            <span className="flex items-center justify-between gap-2 text-xs font-medium text-gray-500">
              <span className={activa ? "text-primary" : ""}>{f.n}. {NOMBRE_SECCION[f.n]}</span>
              <span aria-hidden className={activa ? "text-primary" : "text-gray-400"}>{f.icono}</span>
            </span>
            <span className={`mt-1 block truncate text-xl font-semibold tabular-nums tracking-tight sm:text-2xl ${f.tono}`}>{f.cifra}</span>
            <span className="mt-0.5 block truncate text-[11px] text-gray-500">{f.nota}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Al pie de la sección: pasar a la anterior o a la siguiente sin volver arriba. */
function Pasar({ abierta, onAbrir }: { abierta: NumSeccion; onAbrir: (n: NumSeccion) => void }) {
  const ant = abierta > 1 ? (abierta - 1) as NumSeccion : null, sig = abierta < 4 ? (abierta + 1) as NumSeccion : null;
  const boton = "inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:border-primary hover:text-primary";
  return (
    <div className="flex items-center justify-between gap-3">
      {ant ? <button type="button" className={boton} onClick={() => onAbrir(ant)}><ChevronLeft className="h-3.5 w-3.5" aria-hidden />{ant}. {NOMBRE_SECCION[ant]}</button> : <span />}
      {sig ? <button type="button" className={boton} onClick={() => onAbrir(sig)}>{sig}. {NOMBRE_SECCION[sig]}<ChevronRight className="h-3.5 w-3.5" aria-hidden /></button> : <span />}
    </div>
  );
}

function Seccion({ n, titulo, fuente, icono, derecha, children }: { n: number; titulo: string; fuente: string; icono: ReactNode; derecha?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-3xl border border-gray-200/80 bg-white p-5 sm:p-7" aria-labelledby={`seccion-${n}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`seccion-${n}`} className="text-lg font-semibold tracking-tight text-gray-900 sm:text-xl">{n}. {titulo}</h2>
          <p className="mt-0.5 text-sm text-gray-500">{fuente}</p>
        </div>
        <div className="flex shrink-0 items-center gap-3 text-gray-400">
          {derecha}
          <span aria-hidden>{icono}</span>
        </div>
      </header>
      <div className="mt-4">{children}</div>
    </section>
  );
}

// ─────────────────────────── 1. Ventas por sede ───────────────────────────
const COLOR_SEDE: Record<number, string> = { 1: "#4A7C66", 2: "#8AA89D", 3: "#C0CEC7" };

function SeccionVentas({ v, tarjetas, sede, onSede, enCurso, nombre, mes }: { v: VentasAlcance; tarjetas: TarjetaVentas[]; sede: number | null; onSede: (id: number | null) => void; enCurso: boolean; nombre: string; mes: string }) {
  const avance = enCurso ? Math.min(100, (v.dia / v.diasDelMes) * 100) : 100;
  const pctMeta = v.meta ? Math.min(100, (v.ventas / v.meta) * 100) : null;
  const final = enCurso ? v.proyeccion : v.ventas;
  const vsMeta = v.meta && final !== null ? final - v.meta : null;
  const total = tarjetas.reduce((t, x) => t + x.ventas, 0);
  return (
    <Seccion n={1} titulo="Ventas por sede" fuente={`Fuente: Byte${v.hastaTexto && enCurso ? ` · ${v.hastaTexto}` : ""}`} icono={<BarChart3 className="h-5 w-5" />}>
      <div className="rounded-2xl bg-gray-50 p-4 sm:p-5">
        <div className="text-[11px] font-medium uppercase tracking-wider text-gray-500">{sede === null ? "Ventas totales del mes" : `Ventas de ${nombre} en el mes`}</div>
        <div className="mt-1.5 flex flex-wrap items-end gap-x-3 gap-y-1">
          <span className="text-4xl font-semibold tabular-nums leading-none tracking-tight text-gray-900 sm:text-5xl">{soles(v.ventas)}</span>
          {v.deltaPct !== null && <span className="inline-flex items-center gap-1 pb-1 text-sm text-gray-500"><Delta pct={v.deltaPct} /> <span className="text-xs">vs. mismos días del mes pasado</span></span>}
        </div>
        <p className="mt-1.5 text-sm text-gray-500">{sede === null ? "Consolidado de 3 sedes" : nombre}{v.hastaTexto && enCurso ? ` · vendido ${v.hastaTexto}` : ""}</p>
        {v.meta !== null && pctMeta !== null && (
          <div className="mt-4">
            <div className="relative h-2.5 overflow-hidden rounded-full bg-gray-200" role="meter" aria-valuemin={0} aria-valuemax={v.meta} aria-valuenow={v.ventas} aria-label="Ventas contra la meta del mes">
              <div className={`absolute inset-y-0 left-0 rounded-full ${v.ventas >= v.meta ? "bg-emerald-600" : "bg-primary"}`} style={{ width: `${pctMeta}%` }} />
              {enCurso && <div className="absolute -inset-y-0.5 w-0.5 bg-gray-800/50" style={{ left: `${avance}%` }} title="Lo que va del mes" />}
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-gray-500">
              <span>{Math.round((v.ventas / v.meta) * 100)}% de la meta de {soles(v.meta)}{enCurso ? ` · va ${Math.round(avance)}% del mes` : ""}</span>
              {vsMeta !== null && (
                <span className={`font-medium ${vsMeta >= 0 ? "text-emerald-700" : "text-amber-700"}`}>
                  {enCurso ? `Al ritmo actual cierra en ${soles(final!)} · ` : ""}{soles(vsMeta)} {vsMeta >= 0 ? "sobre" : "bajo"} la meta
                </span>
              )}
            </div>
          </div>
        )}
        {v.meta === null && enCurso && v.proyeccion !== null && <p className="mt-3 text-xs text-gray-500">Al ritmo actual cierra en {soles(v.proyeccion)}. Sin meta escrita (Sistema de Dirección → Objetivos mensuales) ni presupuesto aprobado, no hay contra qué medirlo.</p>}
        <p className="mt-3 border-t border-gray-200 pt-2.5 text-xs text-gray-500">
          Mínimo del día: <b className={TEXTO[v.equilibrio.tono]}>{v.equilibrio.texto}</b> · {v.equilibrio.detalle.charAt(0).toLowerCase()}{v.equilibrio.detalle.slice(1)}
        </p>
      </div>

      <p className="mt-4 text-[11px] text-gray-400">Toca una sede para ver las demás secciones solo de ella{sede !== null ? "; toca otra vez para volver al grupo" : ""}.</p>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {tarjetas.map((t) => {
          const elegida = sede === t.businessId;
          return (
            <button
              key={t.businessId} type="button" onClick={() => onSede(elegida ? null : t.businessId)} aria-pressed={elegida}
              className={`min-w-0 rounded-2xl border bg-white p-4 text-left transition-colors hover:border-gray-400 focus-visible:outline-2 focus-visible:outline-primary ${elegida ? "border-primary ring-1 ring-primary" : "border-gray-200"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-medium text-gray-900"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLOR_SEDE[t.businessId] }} aria-hidden />{t.nombre}</span>
                {t.ebitdaPct !== null && t.ebitdaTono && (
                  <span className={`text-[11px] font-semibold tabular-nums ${TEXTO[t.ebitdaTono]}`} title={t.ebitdaEstimado ? "EBITDA estimado al cierre, de cada 100 vendidos" : "EBITDA de cada 100 vendidos"}>EBITDA {entero(t.ebitdaPct)}%{t.ebitdaEstimado ? " est." : ""}</span>
                )}
              </span>
              <span className="mt-1 block text-2xl font-semibold tabular-nums tracking-tight text-gray-900">{soles(t.ventas)}</span>
              <span className="mt-0.5 block text-xs text-gray-500">{t.pctGrupo === null ? "—" : `${pct1(t.pctGrupo)} del grupo`}</span>
              {t.aviso && <span className="mt-1.5 block text-[11px] leading-snug text-amber-700">⚠ {t.aviso}</span>}
            </button>
          );
        })}
      </div>
      {total > 0 && (
        <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Qué parte de las ventas del grupo pone cada sede">
          {tarjetas.filter((t) => t.ventas > 0).map((t) => <span key={t.businessId} style={{ width: `${(t.ventas / total) * 100}%`, background: COLOR_SEDE[t.businessId] }} />)}
        </div>
      )}
      {sede === null && <p className="mt-2 text-[11px] text-gray-400">Suma de las 3 sedes: incluye lo que Atelier le vende a Fonavi y Centro. En costos y EBITDA ese monto no se cuenta dos veces.</p>}
      <Link
        href={`/grupo/reportes?mes=${mes}${sede !== null ? `&sede=${sede}` : ""}&ventas=dia#ventas-dia`}
        className="mt-3 inline-block text-xs font-medium text-primary hover:underline"
      >Ver las ventas día por día{sede !== null ? ` de ${nombre}` : ""} →</Link>
      <CambiosVentaDiaria mes={mes} sede={sede} />
    </Seccion>
  );
}

// ─────────────────────────── 2. Movimiento de dinero ───────────────────────────
const ENTRO_ETIQUETA: [keyof EntroPor, string][] = [
  ["ventas", "Ventas cobradas"], ["devolucionesSedes", "Devoluciones de otras sedes"], ["prestamos", "Préstamos recibidos"],
  ["rescates", "Rescates de fondos mutuos"], ["otros", "Otros ingresos"],
];

/** De dónde vino lo que entró: solo las ventas son ingreso del negocio; lo demás entró a la cuenta pero no es venta. */
/** `abiertoAlInicio` solo lo usan las pruebas: en pantalla empieza cerrado. */
export function EntroDesglose({ por, abiertoAlInicio = false }: { por?: EntroPor; abiertoAlInicio?: boolean }) {
  const [abierto, setAbierto] = useState(abiertoAlInicio);
  if (!por) return null;
  const filas = ENTRO_ETIQUETA.filter(([k]) => Math.abs(por[k]) >= 0.5);
  if (filas.length === 0) return null;
  const hayNoVenta = filas.some(([k]) => k !== "ventas");
  return (
    <div className="mt-3 border-t border-emerald-100 pt-2">
      <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className="flex w-full items-center justify-between gap-2 text-left text-xs text-gray-600">
        <span>{hayNoVenta ? `Solo ${soles(por.ventas)} son ventas` : "De dónde vino"}</span>
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary">{abierto ? "Cerrar" : "Ver de dónde vino"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${abierto ? "rotate-180" : ""}`} aria-hidden /></span>
      </button>
      {abierto && (
        <>
          <ul className="mt-1.5 space-y-1 text-sm">
            {filas.map(([k, etiqueta]) => (
              <li key={k} className="flex items-baseline justify-between gap-3">
                <span className={k === "ventas" ? "text-gray-800" : "text-gray-600"}>{etiqueta}</span>
                <b className="tabular-nums text-gray-900">{soles(por[k])}</b>
              </li>
            ))}
          </ul>
          {hayNoVenta && <p className="mt-1.5 text-[11px] leading-snug text-gray-500">Lo que no es venta entró a la cuenta, pero no es ingreso del negocio.</p>}
        </>
      )}
    </div>
  );
}

/**
 * El flujo del mes explicado: lo que dejó la operación (sin mover el ahorro) y, aparte, lo que se ahorró o se rescató.
 * Pedido de Jahnn (8-nov-2026): Centro mandó S/6,200 a fondos mutuos en octubre y la tarjeta mostraba −S/1,314 en rojo,
 * como si la operación perdiera. El negativo es real, pero lo explica el ahorro, que sigue siendo plata de los socios.
 */
function FlujoDelMes({ flujo, p }: { flujo: number; p: PuntoFlujo | null }) {
  const [abierto, setAbierto] = useState(false);
  const nuevo = p ? ahorroNuevo(p) : 0, vuelve = p?.recuperado ?? 0;
  const hayAhorro = !!p && (nuevo > 0.5 || vuelve > 0.5 || p.rescate > 0.5 || p.reparto > 0.5);
  if (!p || !hayAhorro || Math.abs(p.flujo - flujo) > 1) {
    return (
      <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-gray-50 p-4">
        <div>
          <div className="text-base font-semibold text-gray-900">Flujo neto del mes</div>
          <div className="text-sm text-gray-500">Entró menos salió</div>
        </div>
        <div className={`text-2xl font-semibold tabular-nums sm:text-3xl ${flujo < 0 ? "text-red-600" : "text-emerald-600"}`}>{solesConSigno(flujo)}</div>
      </div>
    );
  }
  const linea = (texto: string, monto: number, signo: "+" | "−", nota?: string) => (
    <li className="flex items-baseline justify-between gap-3">
      <span className="text-gray-600">{texto}{nota && <span className="block text-[11px] text-gray-400">{nota}</span>}</span>
      <b className="tabular-nums text-gray-900">{signo}{soles(monto)}</b>
    </li>
  );
  const explicadoPorAhorro = p.flujo < 0 && p.neto >= 0;
  return (
    <div className="mt-3 rounded-2xl bg-gray-50 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-base font-semibold text-gray-900">Lo que dejó el mes, sin mover el ahorro</div>
          <div className="text-sm text-gray-500">Entró menos salió, sin contar lo que se ahorró ni lo que se rescató</div>
        </div>
        <div className={`text-2xl font-semibold tabular-nums sm:text-3xl ${p.neto < 0 ? "text-red-600" : "text-emerald-600"}`}>{solesConSigno(p.neto)}</div>
      </div>
      <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
        {abierto ? "Cerrar el detalle" : "Ver cómo se llega a este número"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${abierto ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {abierto && <ul className="mt-2 space-y-1.5 border-t border-gray-200 pt-2.5 text-sm">
        {nuevo > 0.5 && linea("Ahorro nuevo a fondos mutuos", nuevo, "−", "sigue siendo plata de ustedes")}
        {vuelve > 0.5 && (
          <li className="flex items-baseline justify-between gap-3">
            <span className="text-gray-600">Cuota de préstamo devuelta al fondo<span className="block text-[11px] text-gray-400">entró {soles(vuelve)} y se depositó {soles(vuelve)}: ni suma ni resta</span></span>
            <b className="tabular-nums text-gray-400">S/ 0</b>
          </li>
        )}
        {p.rescate > 0.5 && linea("Rescatado del fondo", p.rescate, "+")}
        {p.reparto > 0.5 && linea("Utilidades a socios", p.reparto, "−")}
        <li className="flex items-baseline justify-between gap-3 border-t border-gray-200 pt-2">
          <span className="font-medium text-gray-800">Entró menos salió, con todo</span>
          <b className={`tabular-nums ${p.neto < 0 && p.flujo < 0 ? "text-red-600" : "text-gray-800"}`}>{solesConSigno(p.flujo)}</b>
        </li>
      </ul>}
      {explicadoPorAhorro && (
        <p className="mt-2 rounded-lg bg-sky-50 px-3 py-2 text-xs leading-snug text-sky-800">
          La caja bajó porque se ahorraron {soles(nuevo)}, no porque la operación pierda: ese dinero sigue en el fondo.
        </p>
      )}
    </div>
  );
}

function SeccionDinero({ caja, cortes, saldo, enCurso, cajaHref, flujo, periodo, sede, mes }: { caja: { entro: number; salio: number; flujo: number; entroPor?: EntroPor }; cortes: string | null; saldo: number | null; enCurso: boolean; cajaHref: string; flujo: FlujoCaja | null; periodo: string; sede: number | null; mes: string }) {
  const sinExcel = cortes === null;
  const meses = flujo ? (sede === null ? sumarSedes(flujo.sedes.map((x) => x.meses)) : flujo.sedes.find((x) => x.businessId === sede)?.meses ?? []) : [];
  const puntoDelMes = armarSerie(meses, 99).find((x) => x.mes === mes) ?? null;
  return (
    <Seccion n={2} titulo="Movimiento de dinero" fuente={`Fuente: Excel de Finanzas · flujo de caja${cortes ? ` · ${cortes}` : ""}`} icono={<ArrowLeftRight className="h-5 w-5" />}>
      {sinExcel ? <p className="rounded-2xl bg-gray-50 p-4 text-sm text-gray-500">Todavía no hay Excel de Finanzas de este mes.</p> : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-emerald-50/60 p-4">
              <div className="flex items-center gap-1.5 text-sm text-gray-600"><ArrowDownLeft className="h-4 w-4 text-emerald-600" aria-hidden />Entró a caja</div>
              <div className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-gray-900">{soles(caja.entro)}</div>
              <EntroDesglose por={caja.entroPor} />
            </div>
            <div className="rounded-2xl bg-orange-50/60 p-4">
              <div className="flex items-center gap-1.5 text-sm text-gray-600"><ArrowUpRight className="h-4 w-4 text-red-600" aria-hidden />Salió de caja</div>
              <div className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-gray-900">{soles(caja.salio)}</div>
              <p className="mt-2 text-xs text-gray-500">Incluye gastos, deudas, ahorro y reparto a socios. El detalle está en la sección 3.</p>
            </div>
          </div>
          <FlujoDelMes flujo={caja.flujo} p={puntoDelMes} />
        </>
      )}
      {saldo !== null && enCurso && (
        <div className="mt-3 flex items-center justify-between gap-3 px-1 text-sm">
          <span className="text-gray-600">Saldo disponible hoy en banco y caja</span>
          <b className="tabular-nums text-gray-900">{soles(saldo)}</b>
        </div>
      )}
      <FondosMutuos sede={sede} />
      <PrestamosEntreSedes sede={sede} />
      {/* Las deudas que se pagan mes a mes viven en «Gastos del mes» desde el 8-dic-2026 (una sola pantalla). */}
      <Link href="/grupo/presupuesto" className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 hover:border-primary">
        <span><b className="font-semibold text-gray-900">Préstamos que estamos pagando</b> · cuota, lo pagado y cuándo termina cada uno</span>
        <span className="shrink-0 text-xs font-medium text-primary">Ver en Gastos del mes →</span>
      </Link>
      {!sinExcel && <Link href={cajaHref} className="mt-3 inline-block text-xs font-medium text-primary hover:underline">Ver cómo cuadra con el Excel →</Link>}
      {/* El historial mes a mes (plegado): entró, salió y el acumulado, sin contar el ahorro. */}
      <div className="mt-4"><FlujoDeCaja flujo={flujo} periodo={periodo} /></div>
    </Seccion>
  );
}

// ─────────────────────────── 3. Egresos ───────────────────────────
// El cuerpo (diseño de Jahnn, 1-nov-2026) vive en egresos-seccion.tsx: lo que salió de la cuenta, en sus seis tipos.
function SeccionEgresos({ sedes, sede, enCurso, cajaHref }: { sedes: EgresosPorTipo[] | null | undefined; sede: number | null; enCurso: boolean; cajaHref: string }) {
  return (
    <Seccion n={3} titulo="Egresos" fuente="Fuente: Excel de Finanzas · lo que salió de la cuenta · % de las salidas" icono={<Package className="h-5 w-5" />}>
      <EgresosCuerpo sedes={sedes} sede={sede} enCurso={enCurso} cajaHref={cajaHref} />
    </Seccion>
  );
}

// ─────────────────────────── 4. EBITDA ───────────────────────────
const COLOR_MODELO = { variables: "#DCA64F", fijos: "#5B7FB0", utilidad: "#4A8B72", bolsa: "#9B84BE" };
const TONO_TERMOMETRO = { fragil: "mal", en_camino: "ojo", eficiente: "bien" } as const;

function SeccionEbitda({ cada, cifras, mes, periodo, sede }: { cada: Cada100; cifras: SeisCifras; mes: string; periodo: string; sede: number | null }) {
  const lin = (k: string) => cada.lineas.find((l) => l.clave === k);
  const e = lin("ebitda"), v = lin("variables"), f = lin("fijos"), u = lin("utilidad"), b = lin("bolsa");
  const estimado = cada.modo === "estimado";
  const modelo = v && f && u && b ? [
    { clave: "variables", nombre: "Costos variables", meta: v.meta, color: COLOR_MODELO.variables },
    { clave: "fijos", nombre: "Costos fijos", meta: f.meta, color: COLOR_MODELO.fijos },
    { clave: "utilidad", nombre: "Utilidad", meta: u.meta, color: COLOR_MODELO.utilidad },
    { clave: "bolsa", nombre: "Impuestos, inversión y deudas", meta: b.meta, color: COLOR_MODELO.bolsa },
  ] : [];
  return (
    <Seccion n={4} titulo="EBITDA · Eficiencia operativa" fuente="Lo que deja la operación después de costos variables y fijos" icono={<Gauge className="h-5 w-5" />}>
      {cada.modo === "sin-datos" || !e ? (
        <p className="rounded-2xl bg-gray-50 p-4 text-sm text-gray-500">Todavía sin EBITDA{cada.porque ? `: ${cada.porque.charAt(0).toLowerCase()}${cada.porque.slice(1)}` : ""}.</p>
      ) : (
        <>
          <div className="rounded-2xl bg-gray-50 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
                  {estimado ? "EBITDA estimado al cierre" : "EBITDA"}
                  {estimado && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">estimado</span>}
                  {!estimado && cada.provisional && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-500">provisional</span>}
                </div>
                <div className={`mt-1 text-4xl font-semibold tabular-nums tracking-tight sm:text-5xl ${TEXTO[e.tono]}`}>{solesConSigno(e.monto)}</div>
              </div>
              <div className="text-right">
                <div className={`text-3xl font-semibold tabular-nums sm:text-4xl ${TEXTO[e.tono]}`}>{pct1(e.cien)}</div>
                <div className="text-xs text-gray-500">Margen EBITDA</div>
                {cada.termometro && <div className={`mt-1 text-xs font-semibold ${TEXTO[TONO_TERMOMETRO[cada.termometro]]}`}>{ETIQUETA_TERMOMETRO[cada.termometro]}</div>}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">Modelo financiero Yayi&apos;s</h3>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-gray-700 ring-1 ring-inset ring-gray-200">Objetivo</span>
            </div>
            <div className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="De cada S/ 100: costos variables, costos fijos y el EBITDA, que se reparte en utilidad e impuestos, inversión y deudas">
              {modelo.map((m) => <span key={m.clave} style={{ width: `${m.meta}%`, background: m.color }} />)}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
              {modelo.map((m) => (
                <li key={m.clave} className="flex items-start gap-2 text-xs text-gray-500">
                  <i className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: m.color }} aria-hidden />
                  <span><b className="block text-lg font-semibold leading-none tabular-nums text-gray-900">{Math.round(m.meta)}%</b>{m.nombre}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] leading-snug text-gray-500">
              De cada S/ 100: {Math.round(v!.meta)} a costos variables, {Math.round(f!.meta)} a costos fijos y {Math.round(e.meta)} de EBITDA. Ese EBITDA se reparte en {Math.round(u!.meta)} de utilidad y {Math.round(b!.meta)} para impuestos, inversión y deudas.
            </p>
          </div>
          <CadaCien c={cada} />
        </>
      )}
      {/* Lo que se hace con ese EBITDA y cuánto hay que vender para cubrirlo (plegados). */}
      <div className="mt-4 space-y-3">
        {/* Las palancas se mudaron a Sistema de Dirección → Plan del mes (7-dic-2026, pedido de Jahnn: un solo lugar para
            fijar metas y moverlas). Aquí queda el diagnóstico y el enlace. */}
        <Link href="/grupo/direccion?vista=metas"
          className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 hover:bg-primary/10">
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-gray-900">¿Cómo subo este EBITDA?</span>
            <span className="block text-xs text-gray-600">Las palancas viven en Sistema de Dirección → Plan del mes: cuánto vender o recortar para subir X puntos, y fijarlo como meta del mes.</span>
          </span>
          <span className="shrink-0 text-xs font-medium text-primary">Abrir el Plan del mes →</span>
        </Link>
        <DondeSeVaDeSede sede={sede ?? GRUPO} />
        <ProfitFirst cifras={cifras} periodo={periodo} />
        <PuntoEquilibrio mes={mes} periodo={periodo} />
      </div>
    </Seccion>
  );
}

// ─────────────────────────── Las cuatro juntas (la 5, «Alertas gerenciales», se sacó el 1-nov-2026) ───────────────────────────
export function CincoSecciones(p: CincoProps) {
  const [abierta, setAbierta] = useState<NumSeccion>(p.abierta ?? 1);
  // Los egresos se leen aquí (no dentro de la sección 3) porque su total también va en la franja.
  const egresos = useEgresosPorTipo(p.mes);
  // Al entrar, la sección que diga la dirección (?vista=egresos…): recargar o compartir el enlace abre la misma.
  useEffect(() => {
    const v = deVista(new URLSearchParams(window.location.search).get("vista"));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- se lee la dirección solo al montar
    if (v) setAbierta(v);
  }, []);
  const abrir = (n: NumSeccion) => {
    setAbierta(n);
    const url = new URL(window.location.href);
    url.searchParams.set("vista", VISTAS[n]);
    window.history.replaceState(window.history.state, "", url);
  };

  if (!p.cifras || !p.cada) return <p className="text-sm text-gray-500">No se pudieron calcular las cifras de {p.periodo}.</p>;
  const a = alcanceDe(p.cifras, p.sede);
  const cada = p.sede === null ? p.cada.grupo : p.cada.sedes[p.sede] ?? p.cada.grupo;
  const nombre = p.tarjetas.find((t) => t.businessId === p.sede)?.nombre ?? a.nombre;
  const sinExcel = textoCortes(a.cortes) === null;
  const ve = egresos ? vistaEgresos(egresos, p.sede) : null;
  const e = cada.modo !== "sin-datos" ? cada.lineas.find((l) => l.clave === "ebitda") ?? null : null;
  const partes = p.sede === null ? p.cifras.grupo.caja.partes : p.cifras.sedes.find((s) => s.businessId === p.sede)?.caja.partes;
  const operacion = cajaDe(partes)?.operacion ?? null;
  const fichas: Ficha[] = [
    { n: 1, cifra: soles(p.ventas.ventas), tono: "text-gray-900", icono: <BarChart3 className="h-4 w-4" />,
      nota: p.ventas.meta ? `${Math.round((p.ventas.ventas / p.ventas.meta) * 100)}% de la meta` : p.sede === null ? "vendido · 3 sedes" : `vendido · ${nombre}` },
    // Misma cifra que «Flujo de caja» del tablero de arriba: sin préstamos, ahorro, equipos ni utilidades (6-dic-2026).
    { n: 2, cifra: sinExcel ? "—" : solesConSigno(operacion ?? a.caja.flujo), tono: sinExcel ? "text-gray-400" : (operacion ?? a.caja.flujo) < 0 ? "text-red-600" : "text-emerald-700", icono: <ArrowLeftRight className="h-4 w-4" />,
      nota: sinExcel ? "falta el Excel" : operacion !== null ? "dejó la operación" : "entró menos salió" },
    { n: 3, cifra: egresos === undefined ? "…" : ve && ve.total > 0 ? soles(ve.total) : "—", tono: ve && ve.total > 0 ? "text-gray-900" : "text-gray-400", icono: <Package className="h-4 w-4" />,
      nota: egresos === undefined ? "cargando" : ve && ve.total > 0 ? "salió de la cuenta" : "falta el Excel" },
    { n: 4, cifra: e ? pct1(e.cien) : "—", tono: e ? TEXTO[e.tono] : "text-gray-400", icono: <Gauge className="h-4 w-4" />,
      nota: e ? `${cada.modo === "estimado" ? "estimado · " : ""}${cada.termometro ? ETIQUETA_TERMOMETRO[cada.termometro] : "margen"} · ${solesConSigno(e.monto)}` : "sin datos" },
  ];
  return (
    <div className="space-y-4">
      <Franja fichas={fichas} abierta={abierta} onAbrir={abrir} />
      {abierta === 1 && <SeccionVentas v={p.ventas} tarjetas={p.tarjetas} sede={p.sede} onSede={p.onSede} enCurso={p.enCurso} nombre={nombre} mes={p.mes} />}
      {abierta === 2 && <SeccionDinero caja={a.caja} cortes={textoCortes(a.cortes)} saldo={p.saldo} enCurso={p.enCurso} cajaHref={p.cajaHref} flujo={p.flujo ?? null} periodo={p.periodo} sede={p.sede} mes={p.mes} />}
      {abierta === 3 && <SeccionEgresos key={`${p.sede}`} sedes={egresos} sede={p.sede} enCurso={p.enCurso} cajaHref={p.cajaHref} />}
      {abierta === 4 && <SeccionEbitda cada={cada} cifras={p.cifras} mes={p.mes} periodo={p.periodo} sede={p.sede} />}
      <Pasar abierta={abierta} onAbrir={abrir} />
    </div>
  );
}
