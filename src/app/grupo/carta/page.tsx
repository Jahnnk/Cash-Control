"use client";

/**
 * Grupo → La carta (pedido de Jahnn, 10-dic-2026). La carta impresa de Fonavi y Centro (mismo orden y mismas
 * secciones) con lo que cuesta y lo que deja cada producto, y UN veredicto por producto para decidir qué subir,
 * qué impulsar y qué sacar. Solo mira: los precios y la receta se cambian en la ficha única (tocar el nombre).
 * Motor: lib/productos/carta-menu.ts. Datos: getCarta (precio y costo) + getMenuDeCarta (ventas, tarda ~7 s).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus, Search } from "lucide-react";
import { getCarta, guardarOrdenCarta, type ProductoCarta } from "@/app/actions/carta";
import { archivarProductos, getMenuDeCarta, restaurarProducto } from "@/app/actions/productos-panorama";
import { FichaProducto } from "@/components/productos/ficha-producto";
import { Pastilla, SeccionDesplegable, Segmentado } from "@/components/productos/ui";
import { AsistenteReceta } from "@/app/grupo/recetas/nueva-receta";
import { EditorDesdeFicha } from "@/components/productos/editor-desde-ficha";
import { ViajeProductos } from "./viaje";
import { CartaAtelier } from "./carta-atelier";
import { NuevaCarta } from "./nueva-carta";
import { LineaOrdenable, SeccionOrdenable } from "./seccion-ordenable";
import { useToast } from "@/components/toast-provider";
import { BuscadorProducto } from "@/app/grupo/productos/buscador-producto";
import { VentasDeLaCarta, VentasYDatos } from "@/app/grupo/productos/grupo-productos-client";
import { mesLima } from "@/lib/productos/carta-sistema";
import {
  armarCarta, ORDEN_VEREDICTOS, VEREDICTOS, type ClaveVeredicto, type LineaCarta, type MenuCarta, type ProductoEnCarta,
} from "@/lib/productos/carta-menu";
import type { OrdenCarta } from "@/lib/productos/carta-orden";
import { buscador } from "@/lib/productos/busqueda";

/** Precio como en la carta impresa: 25, 2.5, 15.9. */
const precioCarta = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));
const soles = (n: number) => `S/ ${n.toLocaleString("es-PE", { maximumFractionDigits: 0 })}`;
const un = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1));

const COLOR_COSTO = { pasa: "text-red-700", "en-meta": "text-gray-700", holgado: "text-emerald-700" } as const;
/** Las tarjetas de arriba: lo que pide acción. */
const TARJETAS: ClaveVeredicto[] = ["subir", "sacar", "costo", "impulsar"];

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];

const aProducto = (p: ProductoCarta): ProductoEnCarta => ({
  ref: p.ref, nombre: p.nombre, seccion: p.seccion, origen: p.origen, enCarta: p.enCarta, precio: p.precio,
  costoInsumos: p.costoInsumos, retirado: p.retirado,
  vendido: p.byte.some((b) => !b.archivado), parteAtelier: p.parteAtelier ?? 0,
  temporada: p.temporada ?? null, fueraDeTemporada: !!p.temporada?.length && !p.temporada.includes(mesLima()),
});

/** Fonavi + Centro juntas (null) o una sede: la carta es la misma, cambian las ventas y el veredicto. */
const SEDES: { valor: "0" | "2" | "3"; etiqueta: string }[] = [
  { valor: "0", etiqueta: "Fonavi + Centro" }, { valor: "2", etiqueta: "Fonavi" }, { valor: "3", etiqueta: "Centro" },
];

export default function CartaPage() {
  // Lo que trae getCarta tal cual: «Archivar» y «Volver a la carta» lo necesitan (nombres de Byte).
  const [crudos, setCrudos] = useState<ProductoCarta[] | null>(null);
  const [menus, setMenus] = useState<Map<string, MenuCarta> | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [errorMenu, setErrorMenu] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<ClaveVeredicto | null>(null);
  const [q, setQ] = useState("");
  const [sede, setSede] = useState<"0" | "2" | "3">("0");
  /** La carta con su veredicto, o el viaje de lo que hace Atelier (10-dic-2026). */
  const [vista, setVista] = useState<"carta" | "nueva" | "atelier" | "viaje" | "datos">("carta");
  // /grupo/productos redirige aquí con ?vista=datos (el menú Productos se quitó el 11-dic-2026).
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("vista");
    if (v === "datos" || v === "atelier" || v === "viaje" || v === "nueva") void Promise.resolve().then(() => setVista(v));
  }, []);
  const [ficha, setFicha] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  /** Formulario de producto nuevo (null = cerrado; producto = el creado en el sistema que se corrige). */
  // «Nuevo producto» (10-dic-2026) = el mismo asistente de «Nueva receta»; lo de cafetería abre su editor aquí mismo.
  const [alta, setAlta] = useState<"asistente" | "cafeteria" | null>(null);

  /** El orden guardado (null = no se pudo leer: no se arrastra) y, encima, lo que se movió en esta visita. */
  const [ordenLeido, setOrdenLeido] = useState<OrdenCarta | null>(null);
  const [movido, setMovido] = useState<OrdenCarta>({});
  const guardado = useRef<OrdenCarta>({});
  const turno = useRef<Record<string, number>>({});
  const { showToast } = useToast();

  const cargar = useCallback(async () => {
    const r = await getCarta();
    if (r.ok) { setCrudos(r.productos); setOrdenLeido(r.orden); } else setError(r.error);
  }, []);
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- fetch al montar */
    void cargar();
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [cargar]);
  // Las ventas tardan más (leen desde abril): la carta se pinta antes y los veredictos llegan después.
  // Solo en la vista Cafeterías (Cuadro de precios lee las tres vistas de una vez): no leer la historia dos veces.
  const menusDe = useRef<string | null>(null);
  useEffect(() => {
    if (vista !== "carta" || menusDe.current === sede) return;
    menusDe.current = sede;
    let vivo = true;
    setMenus(undefined);
    setErrorMenu(null);
    void getMenuDeCarta(sede === "0" ? null : Number(sede)).then((r) => {
      if (!vivo) { menusDe.current = null; return; }
      if (r.ok) setMenus(new Map(Object.entries(r.menus))); else { setErrorMenu(r.error); setMenus(new Map()); }
    });
    return () => { vivo = false; };
  }, [sede, vista]);

  const productos = useMemo(() => crudos?.map(aProducto) ?? null, [crudos]);
  const porRef = useMemo(() => new Map((crudos ?? []).map((p) => [p.ref, p])), [crudos]);
  const retirados = useMemo(() => (crudos ?? []).filter((p) => p.retirado), [crudos]);
  const orden = useMemo<OrdenCarta>(() => ({ ...ordenLeido, ...movido }), [ordenLeido, movido]);
  const carta = useMemo(() => (productos ? armarCarta(productos, menus, orden) : null), [productos, menus, orden]);

  // Se ve al instante y se guarda detrás. Si falla, vuelve a lo último guardado, salvo que ya haya otro cambio en
  // camino en esa sección (ese lleva la lista completa y decide).
  const mover = async (seccion: string, refs: string[], nombre: string) => {
    const n = (turno.current[seccion] ?? 0) + 1;
    turno.current[seccion] = n;
    setMovido((m) => ({ ...m, [seccion]: refs }));
    const r = await guardarOrdenCarta({ seccion, refs }).catch(() => ({ ok: false as const, error: "No se guardó el nuevo orden." }));
    if (r.ok) { guardado.current[seccion] = refs; return; }
    if (turno.current[seccion] !== n) return;
    setMovido((m) => {
      const previo = { ...m };
      if (guardado.current[seccion]) previo[seccion] = guardado.current[seccion]; else delete previo[seccion];
      return previo;
    });
    showToast(`${r.error} «${nombre}» volvió a su lugar.`, "error");
  };

  const abrirAlta = () => {
    setAviso(null);
    setFicha(null);
    setAlta("asistente");
  };
  // Archivar (1-ene-2027, también lo que ya no se vende): el producto y los nombres de Byte que tenga, en la misma
  // lista de Productos (lib/productos/carta-archivo.ts).
  const archivar = async (p: ProductoCarta) => {
    if (!window.confirm(`¿Archivar «${p.nombre}»? Sale de la carta y deja de evaluarse. No se borra: puedes devolverlo desde «Archivados», al final de la carta.`)) return;
    setOcupado(true);
    const motivo = "sacado-de-carta" as const;
    const r = await archivarProductos([{ nombre: p.nombre, motivo, cartaRef: p.ref }, ...p.byte.filter((x) => !x.archivado).map((x) => ({ nombre: x.nombre, motivo }))])
      .catch(() => ({ ok: false as const, error: "No se pudo archivar. Intenta de nuevo." }));
    setOcupado(false);
    if (!r.ok) { showToast(r.error, "error"); return; }
    setFicha(null);
    showToast(`${p.nombre}: archivado.`);
    await cargar();
  };
  const reactivar = async (p: ProductoCarta) => {
    setOcupado(true);
    let ok = true;
    for (const clave of p.clavesArchivo) ok = (await restaurarProducto(clave).catch(() => ({ ok: false }))).ok && ok;
    setOcupado(false);
    if (ok) showToast(`${p.nombre}: vuelve a la carta.`); else showToast(`No se pudo devolver «${p.nombre}» a la carta. Intenta de nuevo.`, "error");
    await cargar();
  };
  const enFicha = ficha ? porRef.get(ficha) ?? null : null;
  // Por nombre o por sección: «croissant» encuentra todo lo de «Croissants Artesanales» (22-dic-2026).
  const busca = q.trim() !== "";
  const coincide = buscador(q);
  const visible = (l: LineaCarta) => coincide(l.nombre, l.seccion);
  // Sin precio no salen en la carta: al buscarlos se avisa, en vez de parecer que no existen.
  const sinPrecio = busca ? (crudos ?? []).filter((p) => !p.precio && coincide(p.nombre, p.seccion)) : [];
  const resaltada = (l: LineaCarta) => filtro === null || l.veredicto === filtro;
  const leyendo = menus === undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">La carta</h1>
          <p className="text-sm text-gray-500 mt-1">
            Lo que ve el cliente en Fonavi y Centro, con lo que cuesta y cómo se vende cada producto. Toca un producto para ver su ficha y cambiar su precio.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {vista === "carta" && <Segmentado tamano="sm" opciones={SEDES} valor={sede} onChange={setSede} />}
          <button type="button" onClick={abrirAlta} disabled={!!alta || !crudos}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-primary hover:bg-primary-light rounded-xl whitespace-nowrap disabled:opacity-50">
            <Plus className="w-4 h-4" /> Nuevo producto
          </button>
        </div>
      </div>

      {/* Fase 1 de unir Productos a La carta (11-dic-2026): buscar cualquier producto vendido, esté o no en la carta. */}
      <BuscadorProducto month={new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 7)} carta={crudos ?? undefined} onAbrirCarta={setFicha} />

      <Segmentado opciones={[{ valor: "carta" as const, etiqueta: "Cafeterías" }, { valor: "atelier" as const, etiqueta: "Atelier" }, { valor: "viaje" as const, etiqueta: "Viaje del producto" }, { valor: "datos" as const, etiqueta: "Ventas y datos" }, { valor: "nueva" as const, etiqueta: "Cuadro de precios" }]} valor={vista} onChange={setVista} />

      {alta === "asistente" && <AsistenteReceta onCerrar={() => setAlta(null)} onCafeteria={() => setAlta("cafeteria")} />}
      {alta === "cafeteria" && (
        <EditorDesdeFicha sede="cafeterias" recetaRef={null} onCerrar={() => setAlta(null)}
          onGuardada={() => { setAlta(null); setAviso({ tono: "ok", texto: "Receta guardada. Si marcaste «va a la carta», ya aparece aquí." }); void cargar(); }} />
      )}
      {aviso && (
        <p className={`text-sm rounded-xl px-3 py-2 border ${aviso.tono === "ok" ? "text-emerald-800 bg-emerald-50 border-emerald-200" : "text-red-800 bg-red-50 border-red-200"}`}>{aviso.texto}</p>
      )}

      {vista === "viaje" && <ViajeProductos onAbrir={setFicha} />}
      {vista === "atelier" && <CartaAtelier />}
      {/* «Cuadro de precios» (15-dic-2026, antes «Nueva carta»): armar los precios de la próxima carta y ver el EBITDA de cada sede. Solo simula. */}
      {vista === "nueva" && error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {vista === "nueva" && productos && <NuevaCarta productos={productos} orden={orden} onAbrir={setFicha} />}
      {vista === "datos" && <VentasYDatos />}

      {vista === "carta" && error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {vista === "carta" && !carta && !error && <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Leyendo la carta…</p>}

      {vista === "carta" && carta && (
        <>
          {/* Lo que pide acción: cada tarjeta filtra la carta. */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {TARJETAS.map((k) => {
              const v = VEREDICTOS[k];
              const activo = filtro === k;
              return (
                <button key={k} type="button" onClick={() => setFiltro(activo ? null : k)}
                  className={`text-left rounded-2xl border px-4 py-3 transition-colors ${activo ? "border-[#098B5F] bg-emerald-50/60 ring-1 ring-[#098B5F]" : "border-gray-200/80 bg-white hover:bg-gray-50"}`}>
                  <div className="text-[11px] font-medium uppercase tracking-wider text-gray-500">{v.texto}</div>
                  <div className="text-2xl font-semibold text-gray-900 tabular-nums mt-1 leading-none">
                    {leyendo ? <Loader2 className="w-5 h-5 animate-spin text-gray-300" /> : carta.resumen.porVeredicto[k]}
                  </div>
                  <div className="text-xs text-gray-500 mt-1.5">
                    {k === "subir" && !leyendo && carta.resumen.extraMes > 0 ? `+${soles(carta.resumen.extraMes)} al mes si se vende igual (subida de esta ronda)` : "productos"}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600">
            <span><b className="text-gray-900">{carta.resumen.productos}</b> productos en la carta</span>
            {carta.resumen.costoPctVendido !== null && (
              <span title="Costo de insumos sobre lo que se vendió, en los últimos meses. Meta: 30% lo que prepara la cafetería, 22% lo que hace Atelier.">
                Insumos de lo vendido: <b className="text-gray-900">{carta.resumen.costoPctVendido.toFixed(1)}%</b>
              </span>
            )}
            {carta.resumen.gananciaMes > 0 && <span>Deja <b className="text-gray-900">{soles(carta.resumen.gananciaMes)}</b> al mes</span>}
            {leyendo && <span className="inline-flex items-center gap-1 text-gray-400"><Loader2 className="w-3.5 h-3.5 animate-spin" /> leyendo las ventas…</span>}
            {errorMenu && <span className="text-amber-700">{errorMenu} Se muestra solo el costo.</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en la carta"
                className="pl-8 pr-3 py-1.5 text-sm rounded-lg border border-gray-200 w-56 max-w-full" />
            </label>
            {ORDEN_VEREDICTOS.filter((k) => !TARJETAS.includes(k) && carta.resumen.porVeredicto[k] > 0).map((k) => (
              <button key={k} type="button" onClick={() => setFiltro(filtro === k ? null : k)}
                className={`rounded-full ${filtro === k ? "ring-2 ring-[#098B5F]" : ""}`}>
                <Pastilla tono={VEREDICTOS[k].tono}>{VEREDICTOS[k].texto} · {carta.resumen.porVeredicto[k]}</Pastilla>
              </button>
            ))}
            {filtro && <button type="button" onClick={() => setFiltro(null)} className="text-xs text-primary font-medium">Ver toda la carta</button>}
          </div>
          {filtro && <p className="rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-700"><b>{VEREDICTOS[filtro].texto}:</b> {VEREDICTOS[filtro].ayuda}</p>}

          {sinPrecio.length > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Falta el precio, por eso no sale en la carta:{" "}
              {sinPrecio.map((p, i) => <span key={p.ref}>{i > 0 && ", "}<button type="button" onClick={() => setFicha(p.ref)} className="font-medium underline decoration-dotted">{p.nombre}</button></span>)}
            </p>
          )}

          {/* La carta: dos columnas como las páginas de la carta impresa. */}
          <div className="rounded-2xl border border-gray-200/80 bg-white px-4 py-6 sm:px-8">
            <p className="text-center text-xs tracking-[0.3em] text-[#098B5F]/70 mb-6">YAYI&apos;S · MASA MADRE &amp; CAFÉ</p>
            <div className="lg:columns-2 lg:gap-12">
              {carta.secciones.map((s) => {
                const lineas = s.lineas.filter(visible);
                if (lineas.length === 0) return null;
                return (
                  <section key={s.seccion} className="break-inside-avoid mb-8">
                    <h2 className="text-2xl text-[#004C40] border-b border-[#098B5F]/40 pb-1 mb-3">{s.titulo}</h2>
                    {/* Buscando se ve solo una parte de la sección: ahí no se ordena. */}
                    {busca || ordenLeido === null || lineas.length < 2 ? (
                      <ul className="space-y-2">
                        {lineas.map((l) => <Linea key={l.ref} l={l} tenue={!resaltada(l)} onAbrir={() => setFicha(l.ref)} />)}
                      </ul>
                    ) : (
                      <SeccionOrdenable items={lineas} onMover={(refs, p) => void mover(s.seccion, refs, p.nombre)}>
                        {lineas.map((l) => (
                          <LineaOrdenable key={l.ref} item={l}>
                            <CuerpoLinea l={l} tenue={!resaltada(l)} onAbrir={() => setFicha(l.ref)} />
                          </LineaOrdenable>
                        ))}
                      </SeccionOrdenable>
                    )}
                  </section>
                );
              })}
            </div>
          </div>

          {carta.temporada.length > 0 && (
            <SeccionDesplegable titulo="De temporada"
              subtitulo="Se venden solo en sus meses y no salen en la carta impresa. Fuera de temporada no se juzgan. Se cambia en la ficha: «Dónde se vende»."
              resumen={<span className="text-xs text-gray-500">{carta.temporada.filter((l) => !l.fueraDeTemporada).length} activos este mes · {carta.temporada.length} en total</span>}>
              <ul className="space-y-2 max-w-2xl">
                {carta.temporada.filter(visible).map((l) => (
                  <div key={l.ref}>
                    <p className="text-[11px] text-gray-500">{(l.temporada ?? []).map((m) => MESES_CORTOS[m - 1]).join(", ")}{l.fueraDeTemporada ? "" : " · activo ahora"}</p>
                    <Linea l={l} tenue={!resaltada(l)} onAbrir={() => setFicha(l.ref)} />
                  </div>
                ))}
              </ul>
            </SeccionDesplegable>
          )}

          {carta.fuera.length > 0 && (
            <SeccionDesplegable titulo="Solo mostrador"
              subtitulo="Se venden en el mostrador pero no salen en la carta de mesa: panes, bollería, tortas enteras, bolsas de infusión. Se cambia en la ficha: «Dónde se vende»."
              resumen={<span className="text-xs text-gray-500">{busca ? `${carta.fuera.filter(visible).length} coinciden con «${q.trim()}»` : `${carta.fuera.length} productos`}</span>}>
              {/* Agrupado por sección (Bollería, Panadería…); lo que no tiene sección, al final. */}
              <div className="space-y-4 max-w-2xl">
                {[...Map.groupBy(carta.fuera.filter(visible), (l) => l.seccion ?? "Sin sección").entries()]
                  .sort(([a], [b]) => (a === "Sin sección" ? 1 : b === "Sin sección" ? -1 : a.localeCompare(b, "es")))
                  .map(([sec, ls]) => (
                    <div key={sec}>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#004C40]">{sec}</p>
                      <ul className="space-y-2">{ls.map((l) => <Linea key={l.ref} l={l} tenue={!resaltada(l)} onAbrir={() => setFicha(l.ref)} />)}</ul>
                    </div>
                  ))}
              </div>
            </SeccionDesplegable>
          )}

          {retirados.length > 0 && (
            <SeccionDesplegable titulo="Archivados" subtitulo="Ya no se venden: no salen en la carta ni se evalúan. Puedes devolverlos."
              resumen={<span className="text-xs text-gray-500">{retirados.length} productos</span>}>
              <ul className="divide-y divide-gray-100 max-w-2xl">
                {retirados.filter((p) => coincide(p.nombre, p.seccion)).map((p) => (
                  <li key={p.ref} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="text-gray-700">{p.nombre}{p.seccion ? <span className="text-xs text-gray-400"> · {p.seccion}</span> : null}</span>
                    <button type="button" disabled={ocupado} onClick={() => void reactivar(p)} className="text-xs font-medium text-primary disabled:opacity-50">Volver a la carta</button>
                  </li>
                ))}
              </ul>
            </SeccionDesplegable>
          )}

          <p className="text-xs text-gray-500 leading-relaxed">
            Para cambiar el orden de una sección, arrastra el producto; en el celular, mantenlo presionado un momento.
            El % es lo que cuestan los insumos sobre el precio de carta. <span className="text-emerald-700">Verde</span> = holgado,
            <span className="text-red-700"> rojo</span> = pasa la meta: 30% si lo prepara la cafetería, 22% si lo hace Atelier y 55% si la cafetería porciona una torta de Atelier (precio interno).
            «Por semana» es de la sede elegida (o las dos juntas). El veredicto junta el costo con cómo se vende frente al resto de la carta de esa sede, desde abril.
          </p>
        </>
      )}

      {/* Fase 2 (11-dic-2026): las ventas de cada carta, plegadas. Las mismas de Grupo → Productos. */}
      {(vista === "carta" || vista === "atelier") && (
        <SeccionDesplegable key={vista} titulo={vista === "atelier" ? "Ventas de Atelier" : "Ventas de las cafeterías"}
          subtitulo="De los reportes de rotación de Byte: el mes, qué sacar y los últimos 3 meses."
          resumen={<span className="text-xs text-gray-500">El mes · Qué sacar · Últimos 3 meses</span>}>
          <VentasDeLaCarta lado={vista === "atelier" ? "atelier" : "cafeterias"} />
        </SeccionDesplegable>
      )}

      {ficha && (
        <FichaProducto cartaRef={ficha} onCerrar={() => { setFicha(null); void cargar(); }}
          acciones={enFicha && (
            <>
              {/* «Corregir» (formulario viejo de Nuevo producto) se quitó el 10-dic-2026: la receta se edita con
                  «Editar receta», el mismo editor de Recetas y costos. Un solo formulario por cosa. */}
              {!enFicha.retirado && (
                <button type="button" disabled={ocupado} onClick={() => void archivar(enFicha)} className="rounded-lg px-4 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50">Archivar (ya no se vende)</button>
              )}
            </>
          )} />
      )}
    </div>
  );
}

type PropsLinea = { l: LineaCarta; tenue: boolean; onAbrir: () => void };

const Linea = (p: PropsLinea) => <li><CuerpoLinea {...p} /></li>;

function CuerpoLinea({ l, tenue, onAbrir }: PropsLinea) {
  const v = VEREDICTOS[l.veredicto];
  return (
    <button type="button" onClick={onAbrir} className={`w-full text-left group rounded-lg -mx-2 px-2 py-1 hover:bg-emerald-50/50 transition-opacity ${tenue ? "opacity-25" : ""}`}>
      <div className="flex items-baseline gap-2">
        <span className="text-[15px] text-gray-900 group-hover:text-[#004C40]">{l.nombre}</span>
        <span className="flex-1 border-b border-dotted border-gray-300 translate-y-[-3px]" />
        <span className="text-[15px] font-medium text-gray-900 tabular-nums">{precioCarta(l.precio!)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5 text-xs">
        {l.costoPct !== null
          ? <span className={`tabular-nums font-medium ${COLOR_COSTO[l.frente!]}`}
              title={`Insumos S/ ${l.costoInsumos!.toFixed(2)} de S/ ${l.precio!.toFixed(2)}. Meta ${l.metaPct}%${l.viaInterno ? " (lleva un producto de Atelier a precio interno)" : ""}.`}>
              {l.costoPct.toFixed(0)}%
            </span>
          : <span className="text-gray-400">sin costo</span>}
        {l.menu && l.menu.unidadesSemana > 0 && <span className="text-gray-500 tabular-nums">{un(l.menu.unidadesSemana)} por semana</span>}
        {l.menu?.tendencia && <span className="text-gray-400">{l.menu.tendencia}</span>}
        {l.veredicto !== "esperando" && (
          <span title={l.veredicto === "subir" && l.precioMeta ? `Para llegar a la meta haría falta S/ ${precioCarta(l.precioMeta)}.${l.precioSugerido ? "" : " El paso más chico ya es mucho para una ronda: mejor en la siguiente carta."}` : v.ayuda}>
            <Pastilla tono={v.tono}>{v.texto}{l.veredicto === "subir" && l.precioSugerido ? ` → ${precioCarta(l.precioSugerido)}` : ""}</Pastilla>
          </span>
        )}
      </div>
    </button>
  );
}
