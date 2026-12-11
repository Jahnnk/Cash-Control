"use client";

/**
 * «Qué sacar y qué mantener» (Grupo → Productos). Mira cuánto cuesta MANTENER cada producto flojo, no solo cuánto
 * vende: lo que producimos se saca; lo que se compra hecho y dura mucho se queda en el exhibidor. La lectura sale de
 * `lecturaDe` (lib/productos/candidatos.ts), con las reglas a la vista abajo.
 */

import { useEffect, useState } from "react";
import { Archive, ChevronDown, Loader2, RotateCcw } from "lucide-react";
import { archivarProductos, getCandidatosReemplazo, getAtelierQueSacar, restaurarProducto, type CandidatosReemplazo } from "@/app/actions/productos-panorama";
import { efectoEnAtelier, type ItemAtelier, type ResultadoAtelier } from "@/lib/productos/atelier-sacar";
import type { Archivado, Candidato, Lectura, ReventaQueSeMantiene } from "@/lib/productos/candidatos";
import { Pastilla } from "@/components/productos/ui";
import { GraficoDemanda, type SerieDemanda } from "@/components/productos/grafico-demanda";
import { evidenciaDe } from "@/lib/productos/tendencia";

const COLUMNAS: { tipo: Lectura["tipo"]; titulo: string; ayuda: string; barra: string; fondo: string }[] = [
  { tipo: "sacar", titulo: "Sacar", ayuda: "Lo que produces y rota poco: cuesta insumos, tiempo y energía", barra: "#C2412D", fondo: "bg-red-50/50 border-red-100" },
  { tipo: "mantener", titulo: "Mantener aunque venda poco", ayuda: "Lo que compras hecho y dura mucho", barra: "#098B5F", fondo: "bg-emerald-50/50 border-emerald-100" },
  { tipo: "revisar", titulo: "Revisar antes de decidir", ayuda: "Casos dudosos o con datos por completar", barra: "#C8893B", fondo: "bg-amber-50/50 border-amber-100" },
];

const ORIGEN: Record<NonNullable<Candidato["origen"]>, { texto: string; tono: "azul" | "marca" | "verde" | "gris" }> = {
  tienda: { texto: "Se prepara en tienda", tono: "azul" },
  atelier: { texto: "Lo hace Atelier", tono: "marca" },
  reventa: { texto: "Reventa", tono: "verde" },
  "por-definir": { texto: "Origen por definir", tono: "gris" },
};

const soles = (n: number) => `S/ ${n.toLocaleString("es-PE", { maximumFractionDigits: 0 })}`;

export function QueSacar({ candidatos, reventa = [], atelier = [], archivados = [], onCambio }: { candidatos: Candidato[]; reventa?: ReventaQueSeMantiene[]; atelier?: ItemAtelier[]; archivados?: (Archivado & { volvio: boolean })[]; onCambio?: () => void }) {
  const lista = candidatos.filter((c) => c.lectura && c.veredicto !== "observar");
  const sinOrigen = lista.filter((c) => c.origen === null || c.origen === "por-definir").length;
  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-semibold text-gray-900">Qué sacar y qué mantener de mi carta</h4>
        <p className="text-xs text-gray-500 mt-0.5">
          No solo mira cuánto vende cada producto, sino cuánto te cuesta mantenerlo: lo que produces se pierde si no se vende; lo que compras hecho y dura, no.
        </p>
      </div>
      {sinOrigen > 0 && (
        <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">
          {sinOrigen === lista.length
            ? "Todavía no sé de dónde sale cada producto (tienda, Atelier o reventa): falta en la carta."
            : `${sinOrigen} producto${sinOrigen === 1 ? "" : "s"} sin origen en la carta: ${sinOrigen === 1 ? "queda" : "quedan"} en «Revisar».`}
        </p>
      )}
      <ColumnaSacar items={lista.filter((c) => c.lectura!.tipo === "sacar")} atelier={atelier} onCambio={onCambio} />
      <div className="grid gap-3 lg:grid-cols-2">
        {COLUMNAS.filter((col) => col.tipo !== "sacar").map((col) => {
          const items = lista.filter((c) => c.lectura!.tipo === col.tipo);
          const total = items.length + (col.tipo === "mantener" ? reventa.length : 0);
          return (
            <div key={col.tipo} className={`rounded-xl border p-3 ${col.fondo}`}>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.barra }} />
                <span className="text-sm font-semibold text-gray-900">{col.titulo}</span>
                <span className="ml-auto text-xl font-semibold tabular-nums text-gray-900">{total}</span>
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5 mb-2">{col.ayuda}</p>
              <ul className="space-y-2">
                {total === 0 && <li className="text-xs text-gray-400 py-3 text-center">Ninguno</li>}
                {items.map((c) => <Ficha key={c.clave} c={c} atelier={atelier} onCambio={onCambio} />)}
                {col.tipo === "mantener" && reventa.map((r) => <FichaReventa key={r.nombre} r={r} />)}
              </ul>
            </div>
          );
        })}
      </div>
      {onCambio && <YaNoLoHacemos lista={archivados.filter((a) => !a.volvio)} onCambio={onCambio} />}
    </div>
  );
}

/**
 * «Ya no lo hacemos» (pedido de Jahnn, 30-nov-2026): lo que ya no se produce ni se vende deja de salir como
 * sugerido. Usa productos_archivados, la misma lista de «Candidatos a reemplazo». Si vuelve a venderse en un mes
 * posterior, reaparece solo, marcado.
 */
function BotonYaNo({ nombre, atelier = false, ventaDia = null, onCambio }: { nombre: string; atelier?: boolean; ventaDia?: number | null; onCambio?: () => void }) {
  const [guardando, setGuardando] = useState(false);
  if (!onCambio) return null;
  async function archivar() {
    if (!window.confirm(`¿«${nombre}» ya no se hace? Deja de salir como sugerido${atelier ? " en Atelier" : ""}. Si vuelve a venderse, reaparece solo.`)) return;
    setGuardando(true);
    const r = await archivarProductos([{ nombre, motivo: "ya-no-se-vende", ventaDia, atelier }]);
    setGuardando(false);
    if (!r.ok) { window.alert(r.error); return; }
    onCambio!();
  }
  return (
    <button type="button" disabled={guardando} onClick={() => void archivar()}
      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-gray-600 border border-gray-200 bg-white hover:bg-gray-50 rounded-md px-2 py-1 disabled:opacity-50">
      {guardando ? <Loader2 className="w-3 h-3 animate-spin" /> : <Archive className="w-3 h-3" />} Ya no lo hacemos
    </button>
  );
}

/** La lista plegada de lo marcado «Ya no lo hacemos», con «Devolver» por si fue un error. */
function YaNoLoHacemos({ lista, onCambio }: { lista: { clave: string; nombre: string; archivadoEl: string }[]; onCambio: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const [devolviendo, setDevolviendo] = useState<string | null>(null);
  if (lista.length === 0) return null;
  async function devolver(clave: string) {
    setDevolviendo(clave);
    const r = await restaurarProducto(clave);
    setDevolviendo(null);
    if (!r.ok) { window.alert(r.error); return; }
    onCambio();
  }
  return (
    <div className="rounded-xl border border-dashed border-gray-300">
      <button type="button" onClick={() => setAbierta(!abierta)} aria-expanded={abierta}
        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-gray-50 rounded-xl">
        <span className="text-sm font-medium text-gray-700">Ya no lo hacemos <span className="text-xs font-normal text-gray-400">· {lista.length}</span></span>
        <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${abierta ? "rotate-180" : ""}`} />
      </button>
      {abierta && (
        <>
          <p className="px-3 text-[11px] text-gray-500">No salen como sugeridos. Si alguno vuelve a venderse, reaparece solo arriba.</p>
          <ul className="divide-y divide-gray-100 mt-1">
            {lista.map((a) => (
              <li key={a.clave} className="flex items-center gap-3 px-3 py-2">
                <span className="flex-1 min-w-0 text-sm text-gray-800">{a.nombre}</span>
                <span className="text-[11px] text-gray-400 whitespace-nowrap">desde {a.archivadoEl.split("-").reverse().join("/")}</span>
                <button type="button" disabled={devolviendo === a.clave} onClick={() => void devolver(a.clave)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:bg-primary-50 rounded-md px-2 py-1 disabled:opacity-50">
                  {devolviendo === a.clave ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />} Devolver
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** El top 5 para sacar (ya viene ordenado: primero lo que más cuesta mantener) y el resto en un desplegable. */
function ColumnaSacar({ items, atelier, onCambio }: { items: Candidato[]; atelier: ItemAtelier[]; onCambio?: () => void }) {
  const [verResto, setVerResto] = useState(false);
  const col = COLUMNAS[0];
  const top = items.slice(0, 5), resto = items.slice(5);
  return (
    <div className={`rounded-xl border p-3 sm:p-4 ${col.fondo}`}>
      <div className="flex items-center gap-2">
        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.barra }} />
        <span className="text-sm font-semibold text-gray-900">Tu top {Math.min(5, items.length) || 5} para sacar</span>
        <span className="ml-auto text-xs text-gray-500">{items.length} en total</span>
      </div>
      <p className="text-[11px] text-gray-500 mt-0.5 mb-3">{col.ayuda}. Empieza por los primeros: están ordenados por lo que más cuesta mantenerlos.</p>
      {items.length === 0 ? (
        <p className="text-xs text-gray-400 py-3 text-center">Ninguno</p>
      ) : (
        <ol className="grid gap-2 xl:grid-cols-2">
          {top.map((c, i) => <Ficha key={c.clave} c={c} puesto={i + 1} atelier={atelier} onCambio={onCambio} />)}
        </ol>
      )}
      {resto.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setVerResto(!verResto)} aria-expanded={verResto}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 border border-gray-300 bg-white hover:bg-gray-50 rounded-lg px-3 py-1.5">
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${verResto ? "rotate-180" : ""}`} />
            {verResto ? "Ocultar el resto" : `Ver los ${resto.length} restantes`}
          </button>
          {verResto && <ol className="grid gap-2 xl:grid-cols-2 mt-3">{resto.map((c, i) => <Ficha key={c.clave} c={c} puesto={i + 6} atelier={atelier} onCambio={onCambio} />)}</ol>}
        </div>
      )}
    </div>
  );
}

const COLOR_SEDE: Record<number, Pick<SerieDemanda, "color" | "forma">> = {
  2: { color: "#098B5F", forma: "circulo" },
  3: { color: "#6B4FA0", forma: "cuadrado" },
};
const TONO_EVIDENCIA = { rojo: "text-red-800 bg-red-50 border-red-200", verde: "text-emerald-800 bg-emerald-50 border-emerald-200", ambar: "text-amber-900 bg-amber-50 border-amber-200", gris: "text-gray-700 bg-gray-50 border-gray-200" };

type SerieSede = { sede: string; businessId: number; porMes: { month: string; completo: boolean; unidadesDia: number }[] };
/** La evolución del producto: unidades por semana, mes a mes, una línea por sede. */
function Evolucion({ sedes, evidencia }: { sedes: SerieSede[]; evidencia?: { titulo: string; tono: keyof typeof TONO_EVIDENCIA } }) {
  const series: SerieDemanda[] = sedes.map((s) => ({
    nombre: s.sede,
    ...(COLOR_SEDE[s.businessId] ?? { color: "#004C40", forma: "circulo" as const }),
    puntos: s.porMes.map((m) => ({ month: m.month, completo: m.completo, porSemana: m.unidadesDia * 7 })),
  }));
  return (
    <div className="space-y-2 mt-2">
      {evidencia && <p className={`text-xs font-medium rounded-lg border px-2.5 py-1.5 ${TONO_EVIDENCIA[evidencia.tono]}`}>{evidencia.titulo}</p>}
      <GraficoDemanda series={series} />
    </div>
  );
}

function Ficha({ c, puesto, atelier = [], onCambio }: { c: Candidato; puesto?: number; atelier?: ItemAtelier[]; onCambio?: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const o = c.origen ? ORIGEN[c.origen] : null;
  const porSemana = Math.round(c.sedes.reduce((s, x) => s + x.unidadesSemana, 0) * 10) / 10;
  const efecto = c.origen === "atelier" && c.lectura?.tipo === "sacar" ? efectoEnAtelier(c.nombre, atelier) : null;
  return (
    <li className="rounded-lg bg-white border border-gray-200 px-3 py-2">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-gray-900 leading-snug">{puesto !== undefined && <span className="text-gray-400 tabular-nums mr-1.5">{puesto}.</span>}{c.nombre}</span>
        {o && <Pastilla tono={o.tono}>{o.texto}</Pastilla>}
      </div>
      {c.volvioAVenderse && <p className="mt-1"><Pastilla tono="ambar">Lo habías archivado y volvió a venderse</Pastilla></p>}
      {(c.seccion || c.enCarta === false) && (
        <p className="text-[11px] text-gray-400 mt-0.5">{c.enCarta === false ? (c.origen === "reventa" ? "Solo exhibidor · no está en la carta" : "Fuera de la carta digital") : `En la carta · ${c.seccion}`}</p>
      )}
      <p className="text-xs text-gray-600 mt-1 leading-relaxed">{c.lectura!.porQue}</p>
      <p className="text-[11px] text-gray-500 mt-1">
        Vende <b className="tabular-nums text-gray-700">{porSemana}</b> por semana (las dos sedes)
        {c.impactoMes.ganancia !== null && <> · deja <b className="tabular-nums text-gray-700">{soles(c.impactoMes.ganancia)}</b> de ganancia al mes</>}
      </p>
      {efecto && (
        <p className="text-[11px] text-purple-900 bg-purple-50 border border-purple-200 rounded-md px-2 py-1 mt-1.5">
          Lo hace Atelier: si lo sacas, Atelier deja de producir ≈ <b className="tabular-nums">{efecto.cafeterias}</b> por semana
          {efecto.b2b > 0 ? <> y seguiría vendiendo <b className="tabular-nums">{efecto.b2b}</b> por semana a clientes B2B (mira su ficha en la vista Atelier).</> : <> y no tiene otros clientes B2B: dejaría de producirlo.</>}
        </p>
      )}
      {c.lectura?.tipo === "sacar" && c.compras.length > 0 && (
        <ul className="mt-1.5 space-y-0.5">
          {c.compras.map((x) => (
            <li key={x.insumo} className="text-[11px] text-gray-600">
              <span className="text-gray-400">Compra · </span>
              {x.otros.length === 0
                ? <>Dejas de comprar <b className="text-gray-800">{x.insumo}</b>.</>
                : <>Seguirías comprando <b className="text-gray-800">{x.insumo}</b> para {x.otros.length === 6 ? "6 o más" : x.otros.length} producto{x.otros.length === 1 ? "" : "s"} más ({x.otros.slice(0, 3).join(", ")}{x.otros.length > 3 ? "…" : ""}).</>}
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => setAbierta(!abierta)} className="mt-1 inline-flex items-center gap-1 text-[11px] text-primary hover:underline" aria-expanded={abierta}>
        <ChevronDown className={`w-3 h-3 transition-transform ${abierta ? "rotate-180" : ""}`} /> Ver evolución y por qué aparece
      </button>
      {abierta && (
        <>
          <p className="text-[11px] text-gray-500 mt-1">{c.razon} {c.cuando}.</p>
          <Evolucion sedes={c.sedes} evidencia={evidenciaDe(c.sedes.map((x) => ({ sede: x.sede, tendencia: x.tendencia })))} />
        </>
      )}
      <div><BotonYaNo nombre={c.nombre} ventaDia={c.sedes.reduce((t, x) => t + x.ventaDia, 0)} onCambio={onCambio} /></div>
    </li>
  );
}

/** La pestaña «Qué sacar» de Productos: un selector Cafeterías | Atelier (B2C y B2B se deciden por separado). */
export function QueSacarPestana({ month, solo = null }: { month: string; /** En La carta: solo ese lado, sin el selector (11-dic-2026). */ solo?: "cafeterias" | "atelier" | null }) {
  const [vistaElegida, setVista] = useState<"cafeterias" | "atelier">("cafeterias");
  const vista = solo ?? vistaElegida;
  const [data, setData] = useState<CandidatosReemplazo | null>(null);
  const [atelier, setAtelier] = useState<ResultadoAtelier | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorAtelier, setErrorAtelier] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const recargar = () => setVersion((v) => v + 1);
  useEffect(() => {
    let vivo = true;
    void getCandidatosReemplazo(month).then((r) => {
      if (!vivo) return;
      if (r.ok) { setData(r.data); setError(null); } else setError(r.error);
    });
    void getAtelierQueSacar(month).then((r) => {
      if (!vivo) return;
      if (r.ok) { setAtelier(r.data); setErrorAtelier(null); } else setErrorAtelier(r.error);
    });
    return () => { vivo = false; };
  }, [month, version]);
  const boton = (v: "cafeterias" | "atelier", texto: string, sub: string) => (
    <button type="button" onClick={() => setVista(v)} aria-pressed={vista === v}
      className={`flex-1 text-left rounded-xl border px-3 py-2 ${vista === v ? "border-primary bg-primary/5" : "border-gray-200 bg-white hover:bg-gray-50"}`}>
      <span className="block text-sm font-semibold text-gray-900">{texto}</span>
      <span className="block text-[11px] text-gray-500">{sub}</span>
    </button>
  );
  return (
    <section className="bg-white rounded-2xl border border-gray-200/80 p-4 sm:p-6 space-y-4">
      {!solo && <div className="flex gap-2">
        {boton("cafeterias", "Cafeterías", "Fonavi + Centro · lo que ve el cliente")}
        {boton("atelier", "Atelier", "Lo que produce · cafeterías + clientes B2B")}
      </div>}
      {vista === "cafeterias" ? (
        error ? <p className="text-sm text-gray-500">{error}</p>
        : !data ? <div className="flex justify-center py-10 text-gray-400"><Loader2 className="w-5 h-5 animate-spin" /></div>
        : <QueSacar candidatos={data.candidatos} reventa={data.reventaQueSeMantiene} atelier={atelier?.items ?? []} archivados={data.archivados} onCambio={recargar} />
      ) : errorAtelier ? <p className="text-sm text-gray-500">{errorAtelier}</p>
        : !atelier ? <div className="flex justify-center py-10 text-gray-400"><Loader2 className="w-5 h-5 animate-spin" /></div>
        : <QueSacarAtelier r={atelier} onCambio={recargar} />}
    </section>
  );
}

const ESTILO_VEREDICTO = { sacar: "bg-red-50 border-red-200", revisar: "bg-amber-50 border-amber-200" };

/** Atelier: top 5 para dejar de producir + desplegable + los que hay que revisar. */
function QueSacarAtelier({ r, onCambio }: { r: ResultadoAtelier; onCambio: () => void }) {
  const [verResto, setVerResto] = useState(false);
  const sacar = r.items.filter((i) => i.veredicto === "sacar");
  const revisar = r.items.filter((i) => i.veredicto === "revisar");
  const top = sacar.slice(0, 5), resto = sacar.slice(5);
  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-semibold text-gray-900">Qué producir y qué dejar de producir en Atelier</h4>
        <p className="text-xs text-gray-500 mt-0.5">
          Atelier vende a dos clientes: tus cafeterías (Y-) y otros negocios (P-). Aquí se suma lo que piden los dos, porque lo que se produce cuesta insumos, tiempo y energía y se pierde si no se vende.
        </p>
      </div>
      <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">
        Atelier tiene pocos meses de historia confiable ({r.meses.length} {r.meses.length === 1 ? "mes" : "meses"} usados) y el costo se conoce para el {r.coberturaCosto}% de lo vendido. Tómalo como guía, no como sentencia.
      </p>
      <div className={`rounded-xl border p-3 sm:p-4 ${ESTILO_VEREDICTO.sacar}`}>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
          <span className="text-sm font-semibold text-gray-900">Tu top {Math.min(5, sacar.length) || 5} para dejar de producir</span>
          <span className="ml-auto text-xs text-gray-500">{sacar.length} en total</span>
        </div>
        <p className="text-[11px] text-gray-500 mt-0.5 mb-3">Venden poco, dejan poco o van cayendo. Los primeros son los que más cuesta producir.</p>
        {sacar.length === 0 ? <p className="text-xs text-gray-400 py-3 text-center">Ninguno</p>
          : <ol className="grid gap-2 xl:grid-cols-2">{top.map((i, n) => <FichaAtelier key={i.clave} i={i} puesto={n + 1} onCambio={onCambio} />)}</ol>}
        {resto.length > 0 && (
          <div className="mt-3">
            <button type="button" onClick={() => setVerResto(!verResto)} aria-expanded={verResto}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 border border-gray-300 bg-white hover:bg-gray-50 rounded-lg px-3 py-1.5">
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${verResto ? "rotate-180" : ""}`} />
              {verResto ? "Ocultar el resto" : `Ver los ${resto.length} restantes`}
            </button>
            {verResto && <ol className="grid gap-2 xl:grid-cols-2 mt-3">{resto.map((i, n) => <FichaAtelier key={i.clave} i={i} puesto={n + 6} onCambio={onCambio} />)}</ol>}
          </div>
        )}
      </div>
      <div className={`rounded-xl border p-3 ${ESTILO_VEREDICTO.revisar}`}>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
          <span className="text-sm font-semibold text-gray-900">Revisar</span>
          <span className="ml-auto text-xl font-semibold tabular-nums text-gray-900">{revisar.length}</span>
        </div>
        <p className="text-[11px] text-gray-500 mt-0.5 mb-2">Dan señales mixtas: míralos antes de decidir.</p>
        <ul className="space-y-2">
          {revisar.length === 0 && <li className="text-xs text-gray-400 py-3 text-center">Ninguno</li>}
          {revisar.map((i) => <FichaAtelier key={i.clave} i={i} onCambio={onCambio} />)}
        </ul>
      </div>
      <YaNoLoHacemos lista={r.archivados ?? []} onCambio={onCambio} />
    </div>
  );
}

function FichaAtelier({ i, puesto, onCambio }: { i: ItemAtelier; puesto?: number; onCambio?: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const sedes: SerieSede[] = [
    { sede: "Cafeterías (Y-)", businessId: 2, porMes: i.porMes.map((m) => ({ month: m.month, completo: m.completo, unidadesDia: m.cafeterias / 7 })) },
    { sede: "B2B externo (P-)", businessId: 3, porMes: i.porMes.map((m) => ({ month: m.month, completo: m.completo, unidadesDia: m.b2b / 7 })) },
  ];
  return (
    <li className="rounded-lg bg-white border border-gray-200 px-3 py-2">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-gray-900 leading-snug">{puesto !== undefined && <span className="text-gray-400 tabular-nums mr-1.5">{puesto}.</span>}{i.nombre}</span>
        {i.pctCafeterias !== null && <Pastilla tono={i.pctCafeterias >= 70 ? "marca" : i.pctCafeterias <= 30 ? "azul" : "gris"}>{i.pctCafeterias >= 70 ? "Casi todo cafeterías" : i.pctCafeterias <= 30 ? "Casi todo B2B" : "Mixto"}</Pastilla>}
      </div>
      {i.volvio && <p className="mt-1"><Pastilla tono="ambar">Lo habías archivado y volvió a venderse</Pastilla></p>}
      <p className="text-xs text-gray-600 mt-1 leading-relaxed">{i.porQue}</p>
      <p className="text-[11px] text-gray-500 mt-1">
        Cafeterías <b className="tabular-nums text-gray-700">{i.semana.cafeterias}</b> + B2B <b className="tabular-nums text-gray-700">{i.semana.b2b}</b> por semana
        {i.gananciaMes !== null ? <> · deja <b className="tabular-nums text-gray-700">{soles(i.gananciaMes)}</b> de ganancia al mes</> : <> · sin costo en el sistema</>}
      </p>
      {i.veredicto === "sacar" && i.compras.length > 0 && (
        <ul className="mt-1.5 space-y-0.5">
          {i.compras.map((x) => (
            <li key={x.insumo} className="text-[11px] text-gray-600">
              <span className="text-gray-400">Compra · </span>
              {x.otros.length === 0 ? <>Dejas de comprar <b className="text-gray-800">{x.insumo}</b>.</> : <>Seguirías comprando <b className="text-gray-800">{x.insumo}</b> para {x.otros.length === 6 ? "6 o más" : x.otros.length} producto{x.otros.length === 1 ? "" : "s"} más.</>}
            </li>
          ))}
        </ul>
      )}
      {i.pctCafeterias !== null && i.pctCafeterias >= 70 && (
        <p className="text-[11px] text-gray-500 mt-1">Casi todo lo piden las cafeterías: se decide con su carta, en la vista Cafeterías.</p>
      )}
      <button type="button" onClick={() => setAbierta(!abierta)} className="mt-1 inline-flex items-center gap-1 text-[11px] text-primary hover:underline" aria-expanded={abierta}>
        <ChevronDown className={`w-3 h-3 transition-transform ${abierta ? "rotate-180" : ""}`} /> Ver evolución
      </button>
      {abierta && <Evolucion sedes={sedes} />}
      <div><BotonYaNo nombre={i.nombre} atelier onCambio={onCambio} /></div>
    </li>
  );
}

function FichaReventa({ r }: { r: ReventaQueSeMantiene }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <li className="rounded-lg bg-white border border-gray-200 px-3 py-2">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-gray-900 leading-snug">{r.nombre}</span>
        <Pastilla tono="verde">Reventa</Pastilla>
      </div>
      <p className="text-[11px] text-gray-400 mt-0.5">{r.enCarta === false ? "Solo exhibidor · no está en la carta" : r.seccion ? `En la carta · ${r.seccion}` : ""}</p>
      <p className="text-xs text-gray-600 mt-1 leading-relaxed">{r.porQue}</p>
      <p className="text-[11px] text-gray-500 mt-1">
        Vende <b className="tabular-nums text-gray-700">{r.unidadesSemana}</b> por semana (las dos sedes)
        {r.gananciaMes !== null && <> · deja <b className="tabular-nums text-gray-700">{soles(r.gananciaMes)}</b> de ganancia al mes</>}
      </p>
      <button type="button" onClick={() => setAbierta(!abierta)} className="mt-1 inline-flex items-center gap-1 text-[11px] text-primary hover:underline" aria-expanded={abierta}>
        <ChevronDown className={`w-3 h-3 transition-transform ${abierta ? "rotate-180" : ""}`} /> Ver evolución
      </button>
      {abierta && <Evolucion sedes={r.sedes} />}
    </li>
  );
}
