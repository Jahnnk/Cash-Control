"use client";

/**
 * Ficha única de producto (fase 1 de «unificar pricing e ingeniería de menú», 25-nov-2026). La misma ventana se
 * abre desde Recetas y costos, Productos (matriz de la carta) y Dirección → Precios: ruta de precios, su lugar en
 * la matriz y su receta. Los precios de venta se cambian aquí mismo, en la ruta (fase 2); la sección y «volver a
 * lo del Excel», en «En la carta» (fase 3: antes era «Cambiar» en la Carta de las cafeterías); la receta, con
 * «Editar receta» (lleva a Recetas y costos); los insumos, en Insumos y packaging.
 */

import { useEffect, useState, type ReactNode } from "react";
import { Download, Loader2, Pencil, X } from "lucide-react";
import { getFichaProducto, type DatosFicha } from "@/app/actions/ficha-producto";
import { getMenuDeProducto, type MenuDeProducto } from "@/app/actions/productos-panorama";
import { VentasPorMes } from "@/components/productos/ventas-por-mes";
import { RutaPreciosAtelier, RutaPreciosCafeteria, rutaB2B, type GuardarPrecio, type PrecioRuta } from "@/components/productos/ruta-precios";
import { guardarAlcanceVenta, guardarDondeSeVende, guardarNombreCarta, guardarPrecioVenta, guardarSeccionCarta, volverCartaAlExcel } from "@/app/actions/carta";
import { precioPorFoodCost, sugeridoCafeteria, sugeridosAtelier } from "@/lib/precios-sugeridos";
import { CUADRANTES, type Cuadrante } from "@/lib/productos/matriz-carta";
import { Pastilla, Segmentado } from "@/components/productos/ui";
import { FormatosVenta } from "./formatos-venta";
import { ListaPasos, urlWord } from "@/app/grupo/recetas/preparacion";
import { CuadroUsos } from "@/components/productos/usado-en";
import { BotonVistaPrevia } from "@/components/productos/vista-previa-receta";
import { EditorDesdeFicha } from "@/components/productos/editor-desde-ficha";

const soles = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const soles4 = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
const un = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1));
const COLOR: Record<Cuadrante, string> = { estrella: "#098B5F", vaca: "#4A7FB5", interrogante: "#C98A12", perro: "#C0392B" };

const ruta = (guardado: number | null, sugerido: number): PrecioRuta =>
  guardado && guardado > 0 ? { valor: guardado, sugerido: false } : sugerido > 0 ? { valor: sugerido, sugerido: true } : null;

export function FichaProducto({ cartaRef = null, recetaRef = null, nombreByte = null, onCerrar, onEditarReceta, acciones }: {
  cartaRef?: string | null;
  recetaRef?: string | null;
  /** Nombre del producto en Byte (desde la matriz o Precios). */
  nombreByte?: string | null;
  onCerrar: () => void;
  /** En Recetas y costos: abre el editor ahí mismo. En otras pantallas, «Editar receta» lleva a Recetas y costos. */
  onEditarReceta?: (recetaRef: string) => void;
  /** Botones extra al pie (La carta: «Archivar»). */
  acciones?: ReactNode;
}) {
  const [ficha, setFicha] = useState<DatosFicha | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuDeProducto | null>(null);
  const [errorMenu, setErrorMenu] = useState<string | null>(null);
  // Sube en 1 para volver a leer la ficha (tras «volver a lo del Excel»).
  const [vuelta, setVuelta] = useState(0);
  /** «Editar receta» abre aquí mismo el editor de Recetas y costos (10-dic-2026). */
  const [editando, setEditando] = useState<false | "ingredientes" | "preparacion">(false);

  useEffect(() => {
    let vivo = true;
    void getFichaProducto({ cartaRef, recetaRef, nombreByte }).then((r) => {
      if (!vivo) return;
      if (!r.ok) { setError(r.error); return; }
      setFicha(r.ficha);
      // La matriz tarda más (lee las ventas desde abril): llega después. Al releer la ficha no hace falta.
      if (r.ficha.cartaRef && vuelta === 0) {
        void getMenuDeProducto(r.ficha.cartaRef).then((m) => {
          if (!vivo) return;
          if (m.ok) setMenu(m.menu); else setErrorMenu(m.error);
        });
      }
    });
    return () => { vivo = false; };
  }, [cartaRef, recetaRef, nombreByte, vuelta]);

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4" onClick={onCerrar}>
      <div className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}
        role="dialog" aria-label={ficha ? `Ficha de ${ficha.nombre}` : "Ficha del producto"}>
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900">{ficha?.nombre ?? "Ficha del producto"}</h2>
            {ficha && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Pastilla tono={ficha.origen === "Atelier" ? "marca" : "azul"}>{ficha.origen === "Atelier" ? "Lo hace Atelier" : "Se prepara en la cafetería"}</Pastilla>
                {ficha.seccion && <Pastilla>{ficha.seccion}</Pastilla>}
                {!ficha.cartaRef && <Pastilla tono="ambar">No está en la carta</Pastilla>}
              </div>
            )}
          </div>
          <button onClick={onCerrar} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Cerrar"><X className="h-4 w-4" /></button>
        </div>

        <div className="space-y-5 p-4 sm:p-6">
          {error ? <p className="text-sm text-red-700">{error}</p>
            : !ficha ? <div className="flex justify-center py-10 text-gray-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
            : (
              <>
                <Ruta f={ficha} onGuardar={ficha.puedeEditar ? async (campo, precio) => {
                  const r = await guardarPrecioVenta({ campo, precio, cartaRef: ficha.cartaRef, b2bRef: ficha.b2bRef });
                  if (!r.ok) return r.error;
                  setFicha((f) => f && { ...f, precios: { ...f.precios, [campo]: precio }, cambiadoAqui: f.cambiadoAqui || (campo !== "b2b" && !!f.excel) });
                  return null;
                } : undefined} onAlcance={ficha.puedeEditar && ficha.b2bRef ? async (al) => {
                  const r = await guardarAlcanceVenta({ ref: ficha.b2bRef!, ...al });
                  if (!r.ok) return r.error;
                  setFicha((f) => f && { ...f, alcance: al });
                  return null;
                } : undefined} />
                {/* Si no llega al público (elegido), la sección y la matriz de la carta no aplican (29-nov-2026). */}
                {ficha.cartaRef && ficha.puedeEditar && ficha.alcance?.publico !== false && (
                  <EnLaCarta f={ficha} onSeccion={(seccion) => setFicha((f) => f && { ...f, seccion, faltaSeccion: false, cambiadoAqui: f.cambiadoAqui || (!!f.excel && f.excel.seccion !== seccion) })}
                    onReleer={() => setVuelta((v) => v + 1)} />
                )}
                {/* Entera o por porciones, con simulador (11-dic-2026). Solo si se vende de las dos formas. */}
                <FormatosVenta key={ficha.viaje?.atRef ?? "-"} viaje={ficha.viaje} puedeGuardar={ficha.puedeEditar}
                  onGuardado={(ref, precio) => { if (ref === ficha.cartaRef) setFicha((f) => f && { ...f, precios: { ...f.precios, carta: precio }, cambiadoAqui: f.cambiadoAqui || !!f.excel }); }} />
                {ficha.alcance?.publico !== false && <Matriz f={ficha} menu={menu} error={errorMenu} />}
                <Receta f={ficha} />
                {ficha.recetaRef && <CuadroUsos recetaRef={ficha.recetaRef} />}
                <Preparacion f={ficha} onEditar={ficha.puedeEditar && ficha.recetaRef && ficha.recetaSede ? () => setEditando("preparacion") : undefined} />
              </>
            )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-4 py-4 sm:px-6">
          <p className="text-[11px] text-gray-500">El nombre, los precios de venta y la sección se cambian aquí. La receta, con «Editar receta». Los precios de insumos, en Insumos y packaging.</p>
          <div className="flex flex-wrap gap-2">
            {acciones}
            <button onClick={onCerrar} className="rounded-lg px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cerrar</button>
            {ficha?.recetaRef && (
              <button onClick={() => (onEditarReceta && ficha.recetaSede === "atelier" ? onEditarReceta(ficha.recetaRef!) : setEditando("ingredientes"))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-light"><Pencil className="h-4 w-4" /> Editar receta</button>
            )}
          </div>
        </div>
      </div>
    </div>
    {editando && ficha?.recetaRef && ficha.recetaSede && (
      <EditorDesdeFicha sede={ficha.recetaSede} recetaRef={ficha.recetaRef} pestana={editando}
        onCerrar={() => setEditando(false)}
        onGuardada={() => { setEditando(false); setVuelta((v) => v + 1); }} />
    )}
    </>
  );
}

function Ruta({ f, onGuardar, onAlcance }: { f: DatosFicha; onGuardar?: GuardarPrecio; onAlcance?: (a: { publico: boolean; b2b: boolean }) => Promise<string | null> }) {
  if (f.costo === null) {
    return <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Sin costo: no se puede armar la ruta de precios. Revisa su receta en Recetas y costos.</p>;
  }
  if (f.origen === "Cafetería") {
    // Si casi todo viene de Atelier (Carrot Cake, cakes), la meta es la de «¿Cómo deja más?» (food cost 55% → margen
    // 45%), no la de cocina propia (30% → 70%). Una sola meta por ficha (11-dic-2026).
    const fcMeta = f.viaje?.formatos.find((x) => x.ref === f.cartaRef)?.metaCafeteria ?? null;
    return <RutaPreciosCafeteria costo={f.costo} carta={ruta(f.precios.carta, fcMeta ? precioPorFoodCost(f.costo, fcMeta) : sugeridoCafeteria(f.costo))}
      {...(fcMeta ? { meta: 1 - fcMeta } : {})} onGuardar={f.cartaRef ? onGuardar : undefined} />;
  }
  const s = sugeridosAtelier(f.costo, f.precios.interno);
  return <RutaPreciosAtelier costo={f.costo} interno={ruta(f.precios.interno, s.interno)} carta={ruta(f.precios.carta, s.carta)} b2b={rutaB2B(f.b2bByte, f.precios.b2b, s.b2b)}
    editables={{ interno: !!f.cartaRef || !!f.b2bRef, carta: !!f.cartaRef, b2b: !!f.b2bRef }} onGuardar={onGuardar}
    alPublico={!!(f.precios.carta && f.precios.carta > 0)} aB2B={!!f.b2bByte || !!(f.precios.b2b && f.precios.b2b > 0)}
    alcance={f.alcance} onAlcance={onAlcance} />;
}

/** «Nombre en la carta» (1-ene-2027): antes solo se podía cambiar el de la receta, que es otro. */
function NombreEnCarta({ f, onGuardado }: { f: DatosFicha; onGuardado: () => void }) {
  const [valor, setValor] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    const n = (valor ?? "").replace(/\s+/g, " ").trim();
    if (n === f.nombreCarta) { setValor(null); return; }
    setOcupado(true); setError(null);
    const r = await guardarNombreCarta({ cartaRef: f.cartaRef!, nombre: n }).catch(() => ({ ok: false as const, error: "No se pudo guardar el nombre." }));
    setOcupado(false);
    if (!r.ok) { setError(r.error); return; }
    setValor(null);
    onGuardado();
  }

  return (
    <div className="mb-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-gray-500">Nombre en la carta:</span>
        {valor !== null ? (
          <>
            <input autoFocus value={valor} maxLength={80} onChange={(e) => setValor(e.target.value)} aria-label="Nombre en la carta"
              onKeyDown={(e) => { if (e.key === "Enter" && !ocupado) void guardar(); if (e.key === "Escape") { setValor(null); setError(null); } }}
              className="w-64 max-w-full rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-900" />
            <button type="button" disabled={ocupado} onClick={() => void guardar()} className="rounded-lg bg-primary px-3 py-1 font-medium text-white disabled:opacity-50">{ocupado ? "Guardando…" : "Guardar"}</button>
            <button type="button" onClick={() => { setValor(null); setError(null); }} className="px-2 py-1 text-gray-600">Cancelar</button>
          </>
        ) : (
          <>
            <span className="font-medium text-gray-900">{f.nombreCarta}</span>
            <button type="button" onClick={() => setValor(f.nombreCarta ?? "")} aria-label="Cambiar el nombre en la carta" className="inline-flex items-center gap-0.5 text-primary underline decoration-dotted">
              <Pencil className="h-3 w-3" /> cambiar
            </button>
          </>
        )}
      </div>
      {valor !== null && <p className="mt-1 text-[11px] text-gray-500">No cambia el nombre en Byte ni el de la receta.</p>}
      {error && <p className="mt-1 text-red-700">{error}</p>}
    </div>
  );
}

/** Sección y «volver a lo del Excel» (lo que antes hacía «Cambiar» en la Carta de las cafeterías). */
function EnLaCarta({ f, onSeccion, onReleer }: { f: DatosFicha; onSeccion: (s: string) => void; onReleer: () => void }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(f.seccion ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    const s = valor.replace(/\s+/g, " ").trim();
    if (s.length < 2) { setError("Escribe la sección."); return; }
    setOcupado(true); setError(null);
    const r = await guardarSeccionCarta({ cartaRef: f.cartaRef!, seccion: s });
    setOcupado(false);
    if (!r.ok) { setError(r.error); return; }
    setEditando(false);
    // Solo le faltaba la sección: al ponerla ya sale en la carta de mesa.
    if (f.faltaSeccion && donde === "mostrador") setDonde("mesa");
    onSeccion(s);
  }

  // «Dónde se vende»: mesa y mostrador, solo mostrador o de temporada con sus meses (10/11-dic-2026).
  type Donde = "mesa" | "mostrador" | "temporada";
  const [donde, setDonde] = useState<Donde>(f.temporada?.length ? "temporada" : f.soloMostrador ? "mostrador" : "mesa");
  const [meses, setMeses] = useState<number[]>(f.temporada ?? []);
  const [mesesGuardados, setMesesGuardados] = useState<number[]>(f.temporada ?? []);
  async function guardarDonde(d: Donde, ms: number[]) {
    setOcupado(true); setError(null);
    const r = await guardarDondeSeVende({ cartaRef: f.cartaRef!, soloMostrador: d !== "mesa", temporada: d === "temporada" ? ms : null });
    setOcupado(false);
    if (!r.ok) { setError(r.error); return false; }
    setMesesGuardados(d === "temporada" ? ms : []);
    return true;
  }
  async function elegirDonde(d: Donde) {
    if (d === donde) return;
    // De temporada: primero se eligen los meses y se guarda con su botón.
    if (d === "temporada") { setDonde(d); setMeses(mesesGuardados.length ? mesesGuardados : [mesLimaHoy()]); return; }
    if (await guardarDonde(d, [])) setDonde(d);
  }
  const cambiaronMeses = donde === "temporada" && meses.join() !== mesesGuardados.join();

  async function volver() {
    const ex = f.excel;
    const partes = ex ? [ex.nombre !== f.nombreCarta ? `nombre «${ex.nombre}»` : null, ex.precio != null ? `carta ${soles(ex.precio)}` : null, f.origen === "Atelier" ? `interno ${soles(ex.costo)}` : null, ex.seccion ? `sección «${ex.seccion}»` : null].filter(Boolean).join(", ") : "";
    if (!window.confirm(`¿Volver a lo del Excel${partes ? ` (${partes})` : ""}? Se quitan los cambios hechos en el sistema a este producto.`)) return;
    setOcupado(true); setError(null);
    const r = await volverCartaAlExcel(f.cartaRef!);
    setOcupado(false);
    if (!r.ok) { setError(r.error); return; }
    onReleer();
  }

  return (
    <section className="rounded-xl border border-gray-200/80 px-3 py-2.5 text-xs" aria-label="Datos en la carta">
      <NombreEnCarta f={f} onGuardado={onReleer} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-gray-500">Sección de la carta:</span>
        {editando ? (
          <>
            <input autoFocus list="ficha-secciones" value={valor} onChange={(e) => setValor(e.target.value)} aria-label="Sección de la carta" placeholder="Elige o escribe una nueva"
              onKeyDown={(e) => { if (e.key === "Enter") void guardar(); if (e.key === "Escape") setEditando(false); }}
              className="w-48 rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-900" />
            <datalist id="ficha-secciones">{f.secciones.map((s) => <option key={s} value={s} />)}</datalist>
            <button type="button" disabled={ocupado} onClick={() => void guardar()} className="rounded-lg bg-primary px-3 py-1 font-medium text-white disabled:opacity-50">{ocupado ? "Guardando…" : "Guardar"}</button>
            <button type="button" onClick={() => { setEditando(false); setValor(f.seccion ?? ""); setError(null); }} className="px-2 py-1 text-gray-600">Cancelar</button>
          </>
        ) : (
          <>
            {f.seccion
              ? <span className="font-medium text-gray-900">{f.seccion}</span>
              : <span className={`font-medium ${f.faltaSeccion ? "text-amber-700" : "text-gray-900"}`}>{f.faltaSeccion ? "Sin sección: por eso no sale en la carta" : "Sin sección"}</span>}
            <button type="button" onClick={() => { setValor(f.seccion ?? ""); setEditando(true); }} className="inline-flex items-center gap-0.5 text-primary underline decoration-dotted">
              <Pencil className="h-3 w-3" /> {f.seccion ? "cambiar" : "agregar sección"}
            </button>
          </>
        )}
        {f.cambiadoAqui && !editando && (
          <button type="button" disabled={ocupado} onClick={() => void volver()} className="ml-auto text-gray-600 underline decoration-dotted disabled:opacity-50">Volver a lo del Excel</button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-gray-500">Dónde se vende:</span>
        <span className="inline-flex rounded-lg bg-gray-100 p-0.5">
          {([["mesa", "Mesa y mostrador"], ["mostrador", "Solo mostrador"], ["temporada", "De temporada"]] as const).map(([v, t]) => (
            <button key={v} type="button" disabled={ocupado} onClick={() => void elegirDonde(v)} aria-pressed={donde === v}
              className={`rounded-md px-2.5 py-1 font-medium disabled:opacity-50 ${donde === v ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>{t}</button>
          ))}
        </span>
        {donde === "mesa" && !f.seccion && <span className="text-amber-700">Para salir en la carta de mesa necesita sección.</span>}
      </div>
      {donde === "temporada" && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-gray-500">Meses:</span>
          {MESES_FICHA.map((m, i) => {
            const on = meses.includes(i + 1);
            return (
              <button key={m} type="button" disabled={ocupado} aria-pressed={on}
                onClick={() => setMeses((xs) => (on ? xs.filter((x) => x !== i + 1) : [...xs, i + 1].sort((a, b) => a - b)))}
                className={`rounded-full px-2 py-0.5 ring-1 ring-inset disabled:opacity-50 ${on ? "bg-primary text-white ring-primary" : "text-gray-600 ring-gray-200 hover:bg-gray-50"}`}>{m}</button>
            );
          })}
          {cambiaronMeses && (
            <button type="button" disabled={ocupado || meses.length === 0} onClick={() => void guardarDonde("temporada", meses)}
              className="ml-1 rounded-lg bg-primary px-3 py-1 font-medium text-white disabled:opacity-50">{ocupado ? "Guardando…" : "Guardar meses"}</button>
          )}
          <span className="basis-full text-[11px] text-gray-500">No sale en la carta impresa. Fuera de estos meses no se juzga.</span>
        </div>
      )}
      {f.cambiadoAqui && f.excel && (
        <p className="mt-1 text-[11px] text-gray-500">
          Cambiado en el sistema. El Excel dice: {[f.excel.nombre !== f.nombreCarta ? `nombre «${f.excel.nombre}»` : null, f.excel.precio != null ? `carta ${soles(f.excel.precio)}` : null, f.origen === "Atelier" ? `interno ${soles(f.excel.costo)}` : null, f.excel.seccion ? `sección «${f.excel.seccion}»` : null].filter(Boolean).join(" · ")}.
        </p>
      )}
      {error && <p className="mt-1 text-red-700">{error}</p>}
    </section>
  );
}

const MESES_FICHA = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
const mesLimaHoy = () => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", month: "numeric" }).format(new Date()));

const SEDES_MATRIZ = [{ valor: "0" as const, etiqueta: "Juntas" }, { valor: "2" as const, etiqueta: "Fonavi" }, { valor: "3" as const, etiqueta: "Centro" }];

function Matriz({ f, menu, error }: { f: DatosFicha; menu: MenuDeProducto | null; error: string | null }) {
  // Por sede (10-dic-2026): Fonavi no vende igual que Centro. Cada sede se mide contra SU carta.
  const [sede, setSede] = useState<"0" | "2" | "3">("0");
  const [verVentas, setVerVentas] = useState(false);
  const v = menu ? menu.vistas[sede] ?? (sede === "0" ? menu : null) : null;
  // Plegada con la respuesta a la vista, como la receta (29-dic-2026).
  const t = menu?.encontrado ? menu.vistas["0"] ?? menu : null;
  const resumen = !f.cartaRef ? "no está en la carta" : error ? "no se pudo leer" : !menu ? "leyendo ventas…" : !t ? "sin ventas en Byte"
    : [t.cuadrante ? CUADRANTES[t.cuadrante].nombre : t.situacion === "prueba" ? "en prueba" : null, `${un(t.unidadesSemana)} por semana`, t.gananciaMes != null ? `gana ${soles(t.gananciaMes)} al mes` : null].filter(Boolean).join(" · ");
  return (
    <details className="group rounded-xl border border-gray-200/80">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5">
        <span className="text-[13px] font-semibold text-gray-900">Cómo se vende</span>
        <span className="text-right text-xs text-gray-500">{resumen}<span className="ml-1 text-primary group-open:hidden">· ver</span></span>
      </summary>
      <div className="space-y-2 border-t border-gray-100 p-3">
        {menu?.encontrado && (
          <Segmentado tamano="sm" valor={sede} onChange={setSede}
            opciones={SEDES_MATRIZ.map((o) => ({ ...o, deshabilitado: o.valor !== "0" && !menu.vistas[o.valor] }))} />
        )}
      {!f.cartaRef ? <p className="text-xs text-gray-500">No está en la carta de las cafeterías: no entra en la matriz.</p>
        : error ? <p className="text-xs text-red-700">{error}</p>
        : !menu ? <p className="flex items-center gap-2 text-xs text-gray-400"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Ubicando en la matriz con las ventas desde abril…</p>
        : !menu.encontrado ? <p className="text-xs text-gray-500">No aparece en las ventas de Byte de Fonavi y Centro (todavía no se vende o tiene otro nombre en Byte).</p>
        : !v ? <p className="text-xs text-gray-500">Esta sede no lo vende.</p>
        : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {v.cuadrante ? (
                <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: COLOR[v.cuadrante] }}>
                  {CUADRANTES[v.cuadrante].nombre} · {CUADRANTES[v.cuadrante].accion}
                </span>
              ) : (
                <Pastilla tono="gris">{v.situacion === "prueba" ? "Producto nuevo en prueba" : v.situacion === "sin-costo" ? "Sin costo: no se ubica" : "No se ubica"}</Pastilla>
              )}
              {v.tendencia && <span className="text-xs text-gray-600">Tendencia: {v.tendencia}</span>}
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Dato titulo="Por semana" valor={`${un(v.unidadesSemana)} und`} />
              <Dato titulo="Deja por venta" valor={v.margenUnidad != null ? soles(v.margenUnidad) : "—"} />
              <Dato titulo="Venta al mes" valor={v.ventaMes != null ? soles(v.ventaMes) : "—"} />
              <Dato titulo="Ganancia al mes" valor={v.gananciaMes != null ? soles(v.gananciaMes) : "—"} />
            </div>
            {(v.porQue || v.motivoFuera) && <p className="text-xs text-gray-600">{v.porQue ?? v.motivoFuera}{sede !== "0" && v.porQue ? " (frente a la carta de esta sede)" : ""}</p>}
            {sede === "0" && menu.porSede.length > 1 && (
              <p className="text-[11px] text-gray-500">{menu.porSede.map((x) => `${x.sede}: ${un(x.unidadesSemana)} por semana`).join(" · ")}</p>
            )}
            {menu.historial.length > 0 && (
              <button type="button" onClick={() => setVerVentas((x) => !x)} className="text-xs font-medium text-primary hover:underline" aria-expanded={verVentas}>
                {verVentas ? "Ocultar ventas por mes" : "Ver ventas por mes"}
              </button>
            )}
            {verVentas && <VentasPorMes historial={menu.historial} sede={sede} />}
          </div>
        )}
      </div>
    </details>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-lg bg-gray-50 px-2.5 py-1.5">
      <div className="text-[11px] text-gray-500">{titulo}</div>
      <div className="font-semibold tabular-nums text-gray-900">{valor}</div>
    </div>
  );
}

function Receta({ f }: { f: DatosFicha }) {
  const total = f.ingredientes.reduce((a, g) => a + (g.costo ?? 0), 0);
  return (
    <details className="group rounded-xl border border-gray-200/80">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5">
        <span className="text-[13px] font-semibold text-gray-900">Receta</span>
        <span className="text-xs text-gray-500">
          {f.ingredientes.length > 0 ? `${f.ingredientes.length} ingredientes${f.rendimiento ? ` · rinde ${f.rendimiento}` : ""}` : "sin detalle"}
          <span className="ml-1 text-primary group-open:hidden">· ver</span>
        </span>
      </summary>
      <div className="border-t border-gray-100 px-3 py-2">
        {f.ingredientes.length === 0 ? <p className="text-xs text-gray-500">{f.sinReceta}</p> : (
          <table className="w-full text-xs">
            <thead><tr className="text-[10px] uppercase text-gray-500"><th className="py-1 text-left font-medium">Ingrediente</th><th className="py-1 text-right font-medium">Cantidad</th><th className="py-1 text-right font-medium">Costo</th></tr></thead>
            <tbody>
              {f.ingredientes.map((g, i) => (
                <tr key={i} className="border-t border-gray-100">
                  <td className="py-1 pr-2 text-gray-800">{g.nombre}</td>
                  <td className="py-1 text-right tabular-nums text-gray-600">{g.cantidad != null ? `${g.cantidad.toLocaleString("es-PE")} ${g.unidad ?? ""}` : "—"}</td>
                  <td className="py-1 text-right tabular-nums text-gray-800">{g.costo != null ? soles4(g.costo) : "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-gray-200 font-medium">
                <td className="py-1 text-gray-700">{f.origen === "Cafetería" && f.ingredientes[0]?.cantidad == null ? "Por unidad" : "Toda la receta"}</td>
                <td />
                <td className="py-1 text-right tabular-nums text-gray-900">{soles4(total)}</td>
              </tr>
            </tfoot>
          </table>
        )}
        {f.merma > 0 && <p className="mt-1 text-[11px] text-gray-500">Merma de preparación: {Math.round(f.merma * 1000) / 10}%.</p>}
      </div>
    </details>
  );
}

/** Preparación (29-dic-2026): los pasos, su Word y el botón para escribirla. Plegada, como la receta. */
function Preparacion({ f, onEditar }: { f: DatosFicha; onEditar?: () => void }) {
  const x = f.preparacion;
  const pasos = x?.pasos ?? [];
  const datos = [["Características", x?.caracteristicas], ["Recomendaciones", x?.recomendaciones], ["Vida útil", x?.vidaUtil], ["Almacenamiento", x?.almacenamiento], ["Rotulado", x?.rotulado]].filter(([, v]) => v);
  return (
    <details className="group rounded-xl border border-gray-200/80">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5">
        <span className="text-[13px] font-semibold text-gray-900">Preparación</span>
        <span className="text-xs text-gray-500">{pasos.length > 0 ? `${pasos.length} pasos` : "sin escribir"}<span className="ml-1 text-primary group-open:hidden">· ver</span></span>
      </summary>
      <div className="space-y-3 border-t border-gray-100 px-3 py-3">
        {pasos.length > 0 ? <ListaPasos pasos={pasos} /> : <p className="text-xs text-gray-500">Todavía no tiene pasos.</p>}
        {datos.map(([k, v]) => <p key={k} className="whitespace-pre-line text-xs text-gray-800"><span className="font-semibold text-gray-900">{k}: </span>{v}</p>)}
        <div className="flex flex-wrap gap-2">
          {onEditar && (
            <button type="button" onClick={onEditar} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-light">
              <Pencil className="h-3.5 w-3.5" /> {pasos.length > 0 ? "Cambiar preparación" : "Escribir preparación"}
            </button>
          )}
          {onEditar && f.recetaRef && f.ingredientes.length > 0 && <BotonVistaPrevia recetaRef={f.recetaRef} />}
          {onEditar && f.recetaRef && f.ingredientes.length > 0 && (
            <a href={urlWord(f.recetaRef)} className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 px-3 py-1.5 text-xs font-medium text-primary hover:bg-emerald-50">
              <Download className="h-3.5 w-3.5" /> Descargar Word
            </a>
          )}
        </div>
      </div>
    </details>
  );
}
