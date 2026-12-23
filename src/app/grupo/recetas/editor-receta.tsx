"use client";

/**
 * Editor de una receta del sistema: crear una nueva (la masa del Pie de
 * Manzana) o modificar una del Excel sin volver a subirlo. El costo se ve
 * mientras se escribe, con los precios vigentes de la lista.
 */

import { useMemo, useState } from "react";
import { X, Plus, Trash2, Loader2, Save, RotateCcw, ChevronDown } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { TablaOrdenable, TbodyOrdenable } from "@/components/filas-ordenables";
import { BuscadorCosto, TIPO_COSTO, soles4 } from "@/components/buscador-costo";
import { guardarReceta, eliminarReceta } from "@/app/actions/recetas";
import { traerInsumosDeAtelier } from "@/app/actions/nueva-receta";
import { useCrearInsumo } from "@/components/productos/crear-insumo";
import { REF_LISTA_ATELIER, costoDeReceta, costoIngrediente, refDeReceta, type RecetaSistema } from "@/lib/recetas";
import type { CostoPreparacion, DetalleReceta } from "@/lib/costos-preparaciones";
import { Segmentado } from "@/components/productos/ui";
import { CamposPrecio, EditarInsumo } from "./insumo-en-receta";
import { RutaPreciosAtelier, RutaPreciosCafeteria, type PrecioRuta, rutaB2B } from "@/components/productos/ruta-precios";
import { METAS, sugeridoCafeteria, sugeridosAtelier } from "@/lib/precios-sugeridos";
import type { PreciosVenta } from "@/app/actions/recetas";
import { crearProductoCartaCafeteria, guardarAlcanceVenta, guardarPrecioVenta, guardarSeccionCarta, quitarProductoNuevo } from "@/app/actions/carta";
import { comprasPara, precioPorBase, type PrecioCompra } from "@/lib/precio-compra";
import { CATEGORIAS_ATELIER, CATEGORIAS_CAFETERIA, etiquetaCategoria } from "./lista-categorias";
import { aplicarPanadero, enMasa, harinaBase, produccion, sumaPct } from "@/lib/recetas-panadero";

/** Lo que abre el editor. */
export type Borrador = {
  id: number | null;
  nombre: string;
  tipo: RecetaSistema["tipo"];
  categoria: string | null;
  detalle: DetalleReceta;
  /** Ítem del Excel que esta receta reemplaza (y su costo, para comparar). */
  reemplaza: CostoPreparacion | null;
};

type Fila = { id: string; texto: string; item: CostoPreparacion | null; ref: string | null; cantidad: string; unidad: string; pct: string;
  /** Insumo de Producción de esta fila (recetas conectadas): se conserva aunque se cambie el insumo de aquí. */
  prod?: number | null;
  /** Medida de cocina para el recetario: «4 líneas», «c/n». */
  cocina?: string;
  /** Hoja de Producción: para qué se usa («sartén») y gramos de 1 cucharadita. */
  uso?: string; cdta?: string };
const filaVacia = (): Fila => ({ id: crypto.randomUUID(), texto: "", item: null, ref: null, cantidad: "", unidad: "g", pct: "", cocina: "" });
const gramos = (n: number) => n.toLocaleString("es-PE", { maximumFractionDigits: n < 100 ? 1 : 0 });

/** Lo que cuesta agrandar una bebida en la carta (+S/ 2). */
const RECARGO_GRAND = 2;
const UNIDADES: Record<CostoPreparacion["unidad"], string[]> = { kg: ["g", "kg"], l: ["ml", "l"], und: ["und"] };

export function EditorReceta({ borrador, catalogo, archivados = [], precios: preciosIniciales, onCerrar, onGuardada, onPrecioGuardado, sede = "atelier", secciones = [], deAtelier }: {
  /** Cafeterías: insumos que solo están en la lista de Atelier; al guardar se agregan a la suya (23-dic-2026). */
  deAtelier?: CostoPreparacion[];
  /** Secciones de la carta (cafeterías): para el producto nuevo que va a la carta (28-nov-2026). */
  secciones?: string[];
  /** De quién es la receta (26-nov-2026): Atelier o las cafeterías (sin ruta de precios de Atelier ni % panadero). */
  sede?: "atelier" | "cafeterias";
  /** Avisa a la lista que un precio de venta cambió (para no recargar todo). */
  onPrecioGuardado?: () => void;
  /** Precios de venta guardados de este producto (los que falten salen sugeridos). */
  precios?: PreciosVenta;
  /** SKUs de insumos archivados: no se ofrecen para agregar (24-nov-2026). */
  archivados?: string[];
  borrador: Borrador;
  /** Lista vigente (Excel + recetas del sistema). */
  catalogo: CostoPreparacion[];
  onCerrar: () => void;
  onGuardada: () => void;
}) {
  const { showToast } = useToast();
  const origen = sede === "cafeterias" ? "Cafetería" as const : "Atelier" as const;
  const [nombre, setNombre] = useState(borrador.nombre);
  const [tipo, setTipo] = useState(borrador.tipo);
  const [rendimiento, setRendimiento] = useState(borrador.detalle.rendimiento ? String(borrador.detalle.rendimiento) : "");
  const [merma, setMerma] = useState(borrador.detalle.merma ? String(Math.round(borrador.detalle.merma * 1000) / 10) : "");
  const [busy, setBusy] = useState<"guardando" | "borrando" | null>(null);
  // Panes y focaccias en % panadero (26-nov-2026): peso de masa por bandeja + % de cada insumo.
  const [pan, setPan] = useState(!!borrador.detalle.panadero);
  const [llevar, setLlevar] = useState(!!borrador.detalle.paraLlevar);
  // Receta de cafetería sin producto en la carta (nueva o ya guardada): se puede poner en la carta (29-nov-2026).
  const sinCarta = sede === "cafeterias" && !borrador.reemplaza;
  const [categoriaNueva, setCategoriaNueva] = useState(borrador.categoria ?? "");
  const [aLaCarta, setALaCarta] = useState({ va: borrador.id === null, seccion: "", precio: "" });
  // Ya está en la carta: su sección se agrega o se cambia aquí mismo (23-dic-2026; antes solo se podía al crearlo).
  const seccionActual = sede === "cafeterias" ? borrador.reemplaza?.categoria?.trim() ?? "" : "";
  const [seccion, setSeccion] = useState(seccionActual);
  // Ficha técnica para el recetario de cocina (27-nov-2026): pasos, recomendaciones, vida útil y medida de cocina.
  const [fichaTexto, setFichaTexto] = useState({
    pasos: (borrador.detalle.ficha?.pasos ?? []).join("\n"),
    recomendaciones: borrador.detalle.ficha?.recomendaciones ?? "",
    vidaUtil: borrador.detalle.ficha?.vidaUtil ?? "",
  });
  const [verFicha, setVerFicha] = useState(false);
  // El % panadero es solo para panes (27-nov-2026: en una mermelada no tiene sentido). Se muestra si la receta ya lo
  // usa o si es de panadería; en lo demás queda un enlace chico por si una masa nueva lo necesita.
  const esDePan = /\b(pan|panes|panader|focaccia|ciabatta|brioche)/i.test(`${borrador.categoria ?? ""} ${borrador.nombre}`);
  const [verPan, setVerPan] = useState(!!borrador.detalle.panadero || esDePan);
  const [pesoMasa, setPesoMasa] = useState(borrador.detalle.panadero?.pesoMasa ? String(borrador.detalle.panadero.pesoMasa) : "");
  const [piezas, setPiezas] = useState(borrador.detalle.panadero?.piezas ? String(borrador.detalle.panadero.piezas) : "");
  const [bandejas, setBandejas] = useState("1");
  // Receta conectada con Producción (26-nov-2026): Producción copia de aquí el peso y los %.
  const prodId = borrador.detalle.panadero?.produccion ?? null;
  // Receta en gramos conectada con Producción (21-dic-2026, croissant): se guarda su enlace y el de cada insumo.
  const prodDirecto = borrador.detalle.produccion ?? null;
  // Precios de venta: se cambian aquí mismo en la ruta (fase 2, 25-nov-2026).
  const [precios, setPrecios] = useState<PreciosVenta | undefined>(preciosIniciales);
  // El B2B va en la receta del Excel si esta la reemplaza; si no, en la receta del sistema.
  const b2bRef = borrador.reemplaza?.ref ?? (borrador.id !== null ? refDeReceta(borrador.id) : null);
  // Insumos creados aquí mismo (faltaba uno al editar, 25-nov-2026): se suman a la lista sin recargar.
  const [creados, setCreados] = useState<CostoPreparacion[]>([]);
  const [nuevo, setNuevo] = useState<{ fila: number; nombre: string; precio: PrecioCompra } | null>(null);
  // Nombre y precio editados aquí mismo (25-nov-2026): se aplican sobre la lista sin recargar.
  const [editados, setEditados] = useState<Map<string, { nombre: string; costo: number }>>(new Map());
  const [creando, setCreando] = useState(false);
  const [errorNuevo, setErrorNuevo] = useState<string | null>(null);

  // Una receta del sistema que reemplaza a una del Excel se usa por la ref
  // del Excel: si un día se borra, quien la usaba vuelve a la del Excel.
  // La receta no puede usarse a sí misma (ni a la del Excel que reemplaza).
  const lista = useMemo(() => [...catalogo, ...creados, ...(deAtelier ?? [])].map((i) => {
    const e = i.tipo === "insumo" ? editados.get(i.ref) : undefined;
    return e ? { ...i, ...e } : i;
  }), [catalogo, creados, deAtelier, editados]);
  const elegibles = useMemo(() => {
    const propias = new Set([borrador.id !== null ? refDeReceta(borrador.id) : null, borrador.reemplaza?.ref ?? null].filter(Boolean));
    const arch = new Set(archivados.map((s) => s.toUpperCase()));
    return lista.filter((i) => !propias.has(i.ref) && !(i.reemplaza && propias.has(i.reemplaza))
      && !(i.tipo === "insumo" && arch.has(i.ref.trim().toUpperCase())));
  }, [lista, archivados, borrador.id, borrador.reemplaza?.ref]);
  const porRef = useMemo(() => {
    const m = new Map<string, CostoPreparacion>();
    for (const i of lista) { m.set(i.ref, i); if (i.reemplaza) m.set(i.reemplaza, i); }
    return m;
  }, [lista]);

  const [filas, setFilas] = useState<Fila[]>(() => {
    const f = borrador.detalle.ingredientes.map((g) => {
      const item = g.ref ? porRef.get(g.ref) ?? null : null;
      return { id: crypto.randomUUID(), texto: item?.nombre ?? g.nombre, item, ref: item ? g.ref : null, cantidad: String(g.cantidad), unidad: g.unidad, pct: g.pct ? String(g.pct) : "", prod: g.prod ?? null, cocina: g.cocina ?? "", uso: g.uso ?? "", cdta: g.cdta ? String(g.cdta) : "" };
    });
    return f.length > 0 ? f : [filaVacia()];
  });

  const setFila = (i: number, p: Partial<Fila>) => setFilas((prev) => prev.map((f, j) => (j === i ? { ...f, ...p } : f)));

  // Un parecido que ya existe se puede usar aquí si está en la lista de esta receta (o en la de Atelier, que se agrega al guardar).
  const refParecido = (p: { origen: string; sku: string }) => (p.origen === origen ? p.sku : `${REF_LISTA_ATELIER}${p.sku}`);
  const creador = useCrearInsumo({ puedeUsar: (p) => porRef.has(refParecido(p)) });
  const ponerEnFila = (fila: number, item: CostoPreparacion) => {
    setFilas((prev) => prev.map((f, j) => (j !== fila ? f : {
      ...f, texto: item.nombre, item, ref: item.ref, prod: null, unidad: UNIDADES[item.unidad].includes(f.unidad) ? f.unidad : UNIDADES[item.unidad][0],
    })));
    setNuevo(null);
  };

  /** Crea el insumo (Atelier) y lo pone en la fila que lo pedía. */
  async function crearNuevo() {
    if (!nuevo) return;
    const base = precioPorBase(nuevo.precio);
    if (!base) { setErrorNuevo(nuevo.precio.compra === "g" ? "Escribe cuántos g trae y su precio." : "Escribe un precio mayor que cero."); return; }
    setCreando(true);
    setErrorNuevo(null);
    const r = await creador.crear({ origen, nombre: nuevo.nombre, unidad: base.unidad, precio: base.precio });
    setCreando(false);
    if (r.tipo === "error") { setErrorNuevo(r.error); return; }
    if (r.tipo === "cancelado") return;
    if (r.tipo === "usar") { ponerEnFila(nuevo.fila, porRef.get(refParecido(r.insumo))!); return; }
    const item: CostoPreparacion = { ref: r.insumo.sku, tipo: "insumo", nombre: r.insumo.nombre, categoria: "Insumos nuevos", unidad: r.insumo.unidad as CostoPreparacion["unidad"], costo: r.insumo.precio };
    setCreados((prev) => [...prev, item]);
    ponerEnFila(nuevo.fila, item);
    showToast(`${item.nombre}: creado y agregado a la receta.`);
  }

  /** Guardó nombre/precio de un insumo: se ve ya en todas las filas que lo usan. */
  function alEditar(ref: string, cambio: { nombre: string; costo: number }) {
    setEditados((prev) => new Map(prev).set(ref, cambio));
    setFilas((prev) => prev.map((f) => (f.item?.tipo === "insumo" && f.item.ref === ref ? { ...f, texto: cambio.nombre, item: { ...f.item, ...cambio } } : f)));
    showToast(`${cambio.nombre}: guardado. Ya vale en todo el sistema.`);
  }

  const detalle: DetalleReceta = aplicarPanadero({
    rendimiento: Number(rendimiento) > 0 ? Number(rendimiento) : null,
    merma: Math.min(Math.max(Number(merma) || 0, 0), 95) / 100,
    ingredientes: filas
      .filter((f) => f.texto.trim() || f.cantidad || (pan && f.pct))
      .map((f) => ({
        ref: f.ref, nombre: f.item?.nombre ?? f.texto.trim(), unidad: f.unidad, cantidad: Number(f.cantidad),
        ...(pan && Number(f.pct) > 0 ? { pct: Number(f.pct) } : {}),
        ...(f.prod ? { prod: f.prod } : {}),
        ...(f.cocina?.trim() ? { cocina: f.cocina.trim() } : {}),
        ...(f.uso?.trim() ? { uso: f.uso.trim() } : {}),
        ...(Number(f.cdta) > 0 ? { cdta: Number(f.cdta) } : {}),
      })),
    ...(borrador.detalle.byte?.length ? { byte: borrador.detalle.byte } : {}),
    ...(sede === "cafeterias" && tipo === "producto" && llevar ? { paraLlevar: true } : {}),
    ...(fichaTexto.pasos.trim() || fichaTexto.recomendaciones.trim() || fichaTexto.vidaUtil.trim() ? { ficha: {
      pasos: fichaTexto.pasos.split("\n").map((p) => p.replace(/^\s*\d+[.)-]?\s*/, "").trim()).filter(Boolean),
      recomendaciones: fichaTexto.recomendaciones.trim() || null,
      vidaUtil: fichaTexto.vidaUtil.trim() || null,
    } } : {}),
    ...(!pan && prodDirecto ? { produccion: prodDirecto } : {}),
    ...(pan ? { panadero: { pesoMasa: Number(pesoMasa) || 0, piezas: Number(piezas) > 0 ? Number(piezas) : null, ...(prodId ? { produccion: prodId } : {}) } } : {}),
  });
  // Gramos de 1 bandeja por fila (las filas con % los calculan; el orden de `detalle` es el de las filas con algo).
  const calculadas = new Map(filas.filter((f) => f.texto.trim() || f.cantidad || (pan && f.pct)).map((f, k) => [f.id, detalle.ingredientes[k]]));
  const base = pan ? harinaBase(detalle) : null;
  const nBandejas = Number(bandejas);
  const prod = pan && base !== null ? produccion(detalle, nBandejas) : null;
  const c = costoDeReceta(tipo, detalle, (ref) => porRef.get(ref) ?? null);
  const unidadCosto = tipo === "preparacion" ? "kg" : "und";
  // Meta de margen de la sede en cafeterías: si más de la mitad del costo viene de productos de Atelier (cheesecake =
  // base + mermelada), la de los productos de Atelier en la carta (food cost 55%); si no, la de cocina propia (30%).
  const costoAtelier = filas.reduce((t, f) => {
    if (!f.item || !f.item.ref.startsWith("AT-")) return t;
    const k = costoIngrediente(f.item, Number(f.cantidad), f.unidad);
    return t + (k ?? 0);
  }, 0);
  // GRAND (27-nov-2026): la receta «GRAND: <esta bebida>» tiene solo lo extra; el recargo de la carta es +S/ 2.
  const grand = useMemo(() => {
    if (sede !== "cafeterias") return null;
    const clave = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    const g = catalogo.find((i) => clave(i.nombre) === clave(`GRAND: ${nombre}`));
    return g && g.costo > 0 ? { costoExtra: g.costo, recargo: RECARGO_GRAND, receta: g.nombre } : null;
  }, [sede, catalogo, nombre]);
  // Vasos para llevar (27-nov-2026): los insumos de cafetería con «vaso» y «350 ml» / «500 ml» en el nombre.
  const vasosLlevar = useMemo(() => {
    if (sede !== "cafeterias" || !llevar) return null;
    const vaso = (ml: number) => catalogo.find((i) => i.tipo === "insumo" && /vaso/i.test(i.nombre) && new RegExp(`\\b${ml}\\s*ml\\b`, "i").test(i.nombre)) ?? null;
    const v350 = vaso(350), v500 = vaso(500);
    return { vaso350: v350 && v350.costo > 0 ? v350.costo : null, vaso500: v500 && v500.costo > 0 ? v500.costo : null };
  }, [sede, llevar, catalogo]);
  const metaCafeteria = c.total > 0 && costoAtelier / c.total > 0.5 ? 1 - METAS.foodCostAtelierEnCarta : 1 - METAS.foodCostCafeteria;
  const excel = borrador.reemplaza;
  // Ruta de precios: el guardado si lo hay; si no, el sugerido con el costo de ahora.
  const sug = tipo === "producto" && c.costo !== null && c.faltantes.length === 0 ? sugeridosAtelier(c.costo, precios?.interno ?? null) : null;
  const ruta = (guardado: number | undefined, sugerido: number): PrecioRuta =>
    guardado && guardado > 0 ? { valor: guardado, sugerido: false } : sugerido > 0 ? { valor: sugerido, sugerido: true } : null;

  async function guardar() {
    setBusy("guardando");
    // Insumos elegidos de la lista de Atelier: primero se agregan a la de las cafeterías y la receta usa esos.
    let aGuardar = detalle;
    const traer = detalle.ingredientes.flatMap((g) => (g.ref?.startsWith(REF_LISTA_ATELIER) ? [g.ref.slice(REF_LISTA_ATELIER.length)] : []));
    if (traer.length > 0) {
      const t = await traerInsumosDeAtelier(traer);
      if (!t.ok) { setBusy(null); showToast(t.error, "error"); return; }
      aGuardar = { ...detalle, ingredientes: detalle.ingredientes.map((g) => (g.ref?.startsWith(REF_LISTA_ATELIER) ? { ...g, ref: t.refs[g.ref.slice(REF_LISTA_ATELIER.length)] } : g)) };
    }
    // Producto nuevo de cafetería que va a la carta: primero su fila en la carta; la receta la reemplaza (su costo).
    let reemplaza = excel?.ref ?? null;
    if (sinCarta && tipo === "producto" && aLaCarta.va) {
      const precioCarta = Number(aLaCarta.precio.replace(",", "."));
      const p = await crearProductoCartaCafeteria({ nombre, seccion: aLaCarta.seccion.trim() || null, precio: precioCarta > 0 ? precioCarta : null });
      if (!p.ok) { setBusy(null); showToast(p.error, "error"); return; }
      reemplaza = p.ref;
    }
    const seccionNueva = seccion.replace(/\s+/g, " ").trim();
    if (sede === "cafeterias" && excel && seccionNueva && seccionNueva !== seccionActual) {
      const s = await guardarSeccionCarta({ cartaRef: excel.ref, seccion: seccionNueva });
      if (!s.ok) { setBusy(null); showToast(s.error, "error"); return; }
    }
    const r = await guardarReceta({
      id: borrador.id, nombre, tipo, categoria: categoriaNueva.trim() || null, detalle: aGuardar, reemplaza, sede,
    });
    setBusy(null);
    if (!r.ok) {
      if (reemplaza && reemplaza !== (excel?.ref ?? null)) await quitarProductoNuevo(reemplaza); // no dejar la fila suelta en la carta
      showToast(r.error, "error"); return;
    }
    showToast(sede === "cafeterias" ? `"${nombre.trim()}" guardada: ya cuenta en la carta.` : `"${nombre.trim()}" guardada: ya se usa en las mermas.`, "success");
    onGuardada();
  }

  async function borrar() {
    if (borrador.id === null) return;
    const msg = excel
      ? `¿Volver a la receta original? Se borra tu versión de "${nombre}".`
      : `¿Borrar la receta "${nombre}"? Las mermas ya registradas no cambian.`;
    if (!window.confirm(msg)) return;
    setBusy("borrando");
    const r = await eliminarReceta(borrador.id, sede);
    setBusy(null);
    if (!r.ok) { showToast(r.error, "error"); return; }
    showToast(excel ? "Se volvió a la receta original." : "Receta borrada.", "success");
    onGuardada();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onCerrar}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-gray-100 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-gray-900">
              {borrador.id !== null || excel ? "Editar receta" : "Nueva receta"}
            </h2>
          </div>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600 p-1 rounded hover:bg-gray-100" aria-label="Cerrar">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <label className="block">
              <span className="text-[11px] uppercase tracking-wide text-gray-500">Nombre</span>
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="ej. Masa de Pie de Manzana"
                className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
            </label>
            <div>
              <span className="text-[11px] uppercase tracking-wide text-gray-500">Se costea</span>
              <div className="mt-1">
                <Segmentado
                  tamano="sm"
                  valor={tipo}
                  onChange={(v) => { setTipo(v); setRendimiento(""); }}
                  opciones={[
                    { valor: "preparacion", etiqueta: "Por kilo (preparación)" },
                    { valor: "producto", etiqueta: "Por unidad (producto)" },
                  ]}
                />
              </div>
            </div>
          </div>

          {sede !== "cafeterias" && !verPan && (
            <button type="button" onClick={() => setVerPan(true)} className="text-[11px] text-gray-500 underline decoration-dotted">
              ¿Es una masa de pan? Calcular por % panadero
            </button>
          )}
          {sede !== "cafeterias" && verPan && (
          <div className="rounded-xl border border-gray-200 px-4 py-3 space-y-3">
            <label className="flex items-start gap-2 text-sm text-gray-800 cursor-pointer">
              <input type="checkbox" checked={pan} onChange={(e) => setPan(e.target.checked)} className="mt-0.5" />
              <span>
                <span className="font-medium">Pan o focaccia: por % panadero</span>
                <span className="block text-[11px] text-gray-500">Escribe el peso de masa de una bandeja y el % de cada insumo (la harina es 100%). Los gramos salen solos.</span>
              </span>
            </label>
            {pan && (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-[11px] uppercase tracking-wide text-gray-500">Peso de masa cruda por bandeja o pieza base (g)</span>
                  <input type="number" min="0" step="any" value={pesoMasa} onChange={(e) => setPesoMasa(e.target.value)} placeholder="ej. 1520"
                    className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  {base !== null && (
                    <span className="block text-[11px] text-gray-500 mt-1">
                      Harina base: {gramos(base)} g por bandeja · los % suman {sumaPct(detalle).toLocaleString("es-PE", { maximumFractionDigits: 1 })}%
                    </span>
                  )}
                </label>
                {prodId && (
                  <p className="sm:col-span-2 text-[11px] text-primary bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    Conectada con la app de Producción: al guardar, Producción toma este peso y estos % (la hoja de Luis y el plan del día).
                    {filas.some((f) => Number(f.pct) > 0 && !f.prod) && " Los insumos nuevos de la masa hay que agregarlos también en Producción."}
                  </p>
                )}
                {tipo === "preparacion" && (
                  <label className="block">
                    <span className="text-[11px] uppercase tracking-wide text-gray-500">Piezas de venta por bandeja (opcional)</span>
                    <input type="number" min="0" step="any" value={piezas} onChange={(e) => setPiezas(e.target.value)} placeholder="ej. 4 cuartos"
                      className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                  </label>
                )}
              </div>
            )}
          </div>
          )}

          {/* Categoría en la lista de recetas: se puede elegir o cambiar en toda receta (30-nov-2026). */}
          <label className="block max-w-xs">
            <span className="text-[11px] uppercase tracking-wide text-gray-500">Categoría de la receta</span>
            {/* Elegir de la lista o escribir una nueva (11-dic-2026: «Bollería» para los croissants). */}
            <input list="categorias-receta" value={categoriaNueva} onChange={(e) => setCategoriaNueva(e.target.value)} placeholder="Elige o escribe una nueva"
              className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white" />
            <datalist id="categorias-receta">
              {(sede === "cafeterias" ? CATEGORIAS_CAFETERIA : CATEGORIAS_ATELIER).map((c) => <option key={c} value={c}>{etiquetaCategoria(c)}</option>)}
            </datalist>
          </label>

          {sede === "cafeterias" && excel && (
            <label className="block max-w-xs">
              <span className="text-[11px] uppercase tracking-wide text-gray-500">Sección de la carta</span>
              <input list="secciones-carta-editar" value={seccion} onChange={(e) => setSeccion(e.target.value)} placeholder="Elige o escribe una nueva"
                className={`mt-1 w-full border rounded-lg px-3 py-2 text-sm bg-white ${seccion.trim() ? "border-gray-200" : "border-amber-300"}`} />
              <datalist id="secciones-carta-editar">{secciones.map((x) => <option key={x} value={x} />)}</datalist>
              {!seccion.trim() && (
                <span className="mt-1 block text-[11px] text-amber-700">
                  {seccionActual ? `Vacía no cambia nada: sigue en «${seccionActual}».` : "Sin sección no sale en la carta de mesa. Elige una y guarda."}
                </span>
              )}
            </label>
          )}
          {sinCarta && tipo === "producto" && (
            <div className="rounded-xl border border-gray-200 px-4 py-3 space-y-3">
              {tipo === "producto" && (
                <>
                  <label className="flex items-start gap-2 text-sm text-gray-800 cursor-pointer">
                    <input type="checkbox" checked={aLaCarta.va} onChange={(e) => setALaCarta((a) => ({ ...a, va: e.target.checked }))} className="mt-0.5" />
                    <span>
                      <span className="font-medium">Va a la carta</span>
                      <span className="block text-[11px] text-gray-500">{borrador.id === null ? "Se crea el producto en la carta de las cafeterías; su costo sale de esta receta." : "Esta receta todavía no está en la carta: márcalo para crearla ahí con su precio al público."}</span>
                    </span>
                  </label>
                  {aLaCarta.va && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-[11px] uppercase tracking-wide text-gray-500">Sección de la carta</span>
                        <input list="secciones-carta" value={aLaCarta.seccion} onChange={(e) => setALaCarta((a) => ({ ...a, seccion: e.target.value }))} placeholder="ej. Postres"
                          className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                        <datalist id="secciones-carta">{secciones.map((x) => <option key={x} value={x} />)}</datalist>
                        {aLaCarta.seccion.trim()
                          ? <span className="mt-1 block text-[11px] text-gray-500">Elige una o escribe una nueva (ej. Bollería).</span>
                          : <span className="mt-1 block text-[11px] text-amber-700">Sin sección no sale en la carta de mesa: queda en «Solo mostrador». Elige una o escribe una nueva.</span>}
                      </label>
                      <label className="block">
                        <span className="text-[11px] uppercase tracking-wide text-gray-500">Precio al público (S/)</span>
                        <input inputMode="decimal" value={aLaCarta.precio} onChange={(e) => setALaCarta((a) => ({ ...a, precio: e.target.value }))} placeholder="ej. 12"
                          className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {sede === "cafeterias" && tipo === "producto" && (
            <label className="flex items-start gap-2 text-sm text-gray-800 cursor-pointer">
              <input type="checkbox" checked={llevar} onChange={(e) => setLlevar(e.target.checked)} className="mt-0.5" />
              <span>
                <span className="font-medium">También se vende para llevar</span>
                <span className="block text-[11px] text-gray-500">En mesa va en vaso de vidrio. Para llevar se suma el vaso de plástico (350 ml; el GRAND, 500 ml). No lo pongas como ingrediente.</span>
              </span>
            </label>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-[11px] uppercase tracking-wide text-gray-500">
                {tipo === "producto" ? "Unidades que rinde la receta" : "Kg que salen (opcional)"}
              </span>
              <input type="number" min="0" step="any" value={rendimiento} onChange={(e) => setRendimiento(e.target.value)}
                placeholder={tipo === "producto" ? "ej. 20" : `${(c.kilos * (1 - detalle.merma)).toFixed(3)} (la mezcla)`}
                className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
              {tipo === "preparacion" && (
                <span className="block text-[11px] text-gray-400 mt-1">
                  Vacío = el peso de la mezcla menos la merma. Llénalo cuando cambia al cocinar (carnes, reducciones).
                </span>
              )}
            </label>
            <label className="block">
              <span className="text-[11px] uppercase tracking-wide text-gray-500">Merma de preparación (%)</span>
              <input type="number" min="0" max="95" step="any" value={merma} onChange={(e) => setMerma(e.target.value)} placeholder="0"
                className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
            </label>
          </div>

          <div>
            {!pan && prodDirecto && (
              <p className="mb-2 text-[11px] text-primary bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                Conectada con la app de Producción: al guardar, Producción toma estos gramos (la hoja de Luis).
                {filas.some((f) => f.item?.tipo === "insumo" && !f.prod) && " Los insumos nuevos hay que agregarlos también en Producción."}
              </p>
            )}
            <div className="text-[11px] uppercase tracking-wide text-gray-500 mb-1.5">
              {pan ? "Ingredientes (con % = parte de la masa; sin % = cantidad fija por bandeja)" : tipo === "producto" ? "Ingredientes (cantidades para toda la receta; en negativo lo que se quita, ej. −153 g de leche entera)" : "Ingredientes (cantidades para toda la receta)"}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[10px] uppercase text-gray-500 bg-gray-50">
                    <th className="w-6" />
                    <th className="text-left px-2 py-2 font-medium min-w-[240px]">Insumo, preparación o producto</th>
                    {pan && <th className="text-right px-2 py-2 font-medium w-20">%</th>}
                    <th className="text-right px-2 py-2 font-medium w-24">{pan ? "1 bandeja" : "Cantidad"}</th>
                    <th className="text-left px-2 py-2 font-medium w-20">Unidad</th>
                    <th className="text-right px-2 py-2 font-medium w-24">Costo</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <TablaOrdenable items={filas} idDe={(f) => f.id} onMover={setFilas}>
                  {filas.map((f, i) => {
                    const calc = calculadas.get(f.id);
                    const conPct = pan && !!calc && enMasa(calc);
                    const cant = conPct ? calc!.cantidad : Number(f.cantidad);
                    const unid = conPct ? calc!.unidad : f.unidad;
                    const costoFila = f.item && cant !== 0 ? costoIngrediente(f.item, cant, unid) : null;
                    const opciones = f.item ? UNIDADES[f.item.unidad] : ["g", "kg", "ml", "l", "und"];
                    return (
                      <TbodyOrdenable key={f.id} id={f.id}>{(asa) => (
                      <tr className="border-t border-gray-100 align-top">
                        <td className="pl-0.5 pt-1.5 align-top">{asa}</td>
                        <td className="px-1 py-1">
                          <BuscadorCosto
                            value={f.texto}
                            elegido={!!f.item}
                            catalogo={elegibles}
                            placeholder="ej. Harina pastelera"
                            // Otro insumo en la fila: se suelta su pareja de Producción (21-dic-2026).
                            onTexto={(t) => setFila(i, { texto: t, item: null, ref: null, prod: null })}
                            onElegir={(item) => setFila(i, {
                              texto: item.nombre, item, ref: item.reemplaza ?? item.ref, // El mismo insumo en otra fila (ajo para la sartén y para la olla): comparte su pareja de Producción.
                              prod: (item.reemplaza ?? item.ref) === f.ref ? f.prod : filas.find((o) => o.prod && o.ref === (item.reemplaza ?? item.ref))?.prod ?? null,
                              unidad: UNIDADES[item.unidad].includes(f.unidad) ? f.unidad : UNIDADES[item.unidad][0],
                            })}
                          />
                          {f.item ? (
                            <div className="text-[10px] text-primary mt-0.5 px-0.5">
                              {TIPO_COSTO[f.item.tipo]} · {soles4(f.item.costo)} por {f.item.unidad}
                              {f.item.ref.startsWith(REF_LISTA_ATELIER) && " · de Atelier: al guardar se agrega a los insumos de las cafeterías"}
                              {f.item.tipo === "insumo" && !f.item.ref.startsWith(REF_LISTA_ATELIER) && (
                                <>{" · "}<EditarInsumo key={`${f.item.ref}-${f.item.nombre}-${f.item.costo}`} item={f.item} origen={origen} onGuardado={(c) => alEditar(f.item!.ref, c)} /></>
                              )}
                            </div>
                          ) : null}
                          {verFicha && (
                            <input value={f.cocina ?? ""} onChange={(e) => setFila(i, { cocina: e.target.value })} placeholder="En cocina: ej. 4 líneas, c/n"
                              aria-label={`Medida en cocina de ${f.texto || "ingrediente"}`}
                              className="mt-1 w-full rounded border border-dashed border-gray-300 px-2 py-0.5 text-[11px] text-gray-700" />
                          )}
                          {!pan && f.prod && (verFicha || f.uso || f.cdta) ? (
                            <div className="mt-1 flex gap-1">
                              <input value={f.uso ?? ""} onChange={(e) => setFila(i, { uso: e.target.value })} placeholder="Uso: ej. sartén, olla"
                                aria-label={`Uso de ${f.texto || "ingrediente"} en la hoja de producción`}
                                className="min-w-0 flex-1 rounded border border-dashed border-gray-300 px-2 py-0.5 text-[11px] text-gray-700" />
                              <input type="number" min="0" step="any" value={f.cdta ?? ""} onChange={(e) => setFila(i, { cdta: e.target.value })} placeholder="g por cdta"
                                title="Gramos de 1 cucharadita. Si lo llenas, la hoja de producción muestra cucharaditas en vez de gramos."
                                aria-label={`Gramos por cucharadita de ${f.texto || "ingrediente"}`}
                                className="w-24 rounded border border-dashed border-gray-300 px-2 py-0.5 text-[11px] text-gray-700" />
                            </div>
                          ) : null}
                          {f.item ? null : f.texto.trim() ? (
                            <button type="button" onClick={() => { setErrorNuevo(null); setNuevo({ fila: i, nombre: f.texto.trim(), precio: { compra: "kg", gramos: "", precio: "" } }); }}
                              className="text-[11px] text-amber-800 mt-0.5 px-0.5 underline decoration-dotted">
                              ¿No está en la lista? Créalo como insumo nuevo
                            </button>
                          ) : null}
                        </td>
                        {pan && (
                          <td className="px-1 py-1">
                            <input type="number" min="0" step="any" value={f.pct} onChange={(e) => setFila(i, { pct: e.target.value })} placeholder="—"
                              aria-label={`% panadero de ${f.texto || "ingrediente"}`}
                              className="w-full border border-gray-200 rounded px-2 py-1 text-right" />
                          </td>
                        )}
                        <td className="px-1 py-1">
                          {conPct ? (
                            <div className="px-2 py-1 text-right tabular-nums text-gray-700">{gramos(cant)}</div>
                          ) : (
                            <input type="number" step="any" value={f.cantidad} onChange={(e) => setFila(i, { cantidad: e.target.value })}
                              className="w-full border border-gray-200 rounded px-2 py-1 text-right" />
                          )}
                        </td>
                        <td className="px-1 py-1">
                          {conPct ? (
                            <div className="px-1.5 py-1 text-gray-500">{unid}</div>
                          ) : (
                            <select value={f.unidad} onChange={(e) => setFila(i, { unidad: e.target.value })}
                              className="w-full border border-gray-200 rounded px-1.5 py-1 bg-white">
                              {[...new Set([...opciones, f.unidad])].map((u) => <option key={u}>{u}</option>)}
                            </select>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-gray-800">
                          {costoFila !== null ? soles4(costoFila) : "—"}
                        </td>
                        <td className="px-1 py-1 text-center">
                          <button onClick={() => setFilas((p) => p.filter((_, j) => j !== i))} className="text-gray-300 hover:text-red-500 p-0.5" aria-label="Quitar ingrediente">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                      )}</TbodyOrdenable>
                    );
                  })}
                </TablaOrdenable>
              </table>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                onClick={() => setFilas((p) => [...p, filaVacia()])}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 border border-gray-300 bg-white hover:bg-gray-50 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" /> Agregar ingrediente
              </button>
              <button
                onClick={() => {
                  const vacia = filas.findIndex((f) => !f.item);
                  if (vacia === -1) setFilas((p) => [...p, filaVacia()]);
                  setErrorNuevo(null);
                  setNuevo({ fila: vacia === -1 ? filas.length : vacia, nombre: vacia === -1 ? "" : filas[vacia].texto.trim(), precio: { compra: "kg", gramos: "", precio: "" } });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-primary border border-primary/40 bg-white hover:bg-emerald-50 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" /> Insumo nuevo
              </button>
            </div>

            {nuevo && (
              <div className="mt-3 rounded-xl border border-primary/30 bg-emerald-50/40 p-3 space-y-2">
                <div className="text-sm font-semibold text-gray-900">Insumo o packaging nuevo {sede === "cafeterias" ? "de las cafeterías" : "de Atelier"}</div>
                <p className="text-[11px] text-gray-500">Queda en Grupo → Insumos y packaging y sirve para todas las recetas. El precio es por la unidad de compra.</p>
                <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
                  <label className="text-[11px] text-gray-500">Nombre
                    <input autoFocus value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="ej. Caja para casita"
                      className="mt-1 block w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900" />
                  </label>
                  <CamposPrecio valor={nuevo.precio} onCambio={(v) => setNuevo({ ...nuevo, precio: v })} opciones={comprasPara(null)} onEnter={() => void crearNuevo()} />
                </div>
                {errorNuevo && <p className="text-xs text-red-700">{errorNuevo}</p>}
                {creador.aviso}
                <div className="flex gap-2">
                  <button onClick={() => void crearNuevo()} disabled={creando}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-primary rounded-lg disabled:opacity-50">
                    {creando && !creador.aviso && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Crear y usar
                  </button>
                  <button onClick={() => { creador.cerrar(); setNuevo(null); }} className="px-3 py-1.5 text-xs text-gray-600">Cancelar</button>
                </div>
              </div>
            )}
          </div>

          {/* Ficha para el recetario de cocina (27-nov-2026): plegada; no toca el costo. */}
          <div className="rounded-xl border border-gray-200">
            <button type="button" onClick={() => setVerFicha((v) => !v)} aria-expanded={verFicha}
              className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left">
              <span>
                <span className="block text-sm font-medium text-gray-900">Ficha para el recetario</span>
                <span className="block text-[11px] text-gray-500">
                  {fichaTexto.pasos.trim()
                    ? `${fichaTexto.pasos.split("\n").filter((p) => p.trim()).length} pasos${fichaTexto.vidaUtil.trim() ? " · vida útil" : ""}${fichaTexto.recomendaciones.trim() ? " · recomendaciones" : ""}`
                    : "Pasos de preparación, recomendaciones, vida útil y medida de cocina. No cambia el costo."}
                </span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${verFicha ? "rotate-180" : ""}`} />
            </button>
            {verFicha && (
              <div className="space-y-3 border-t border-gray-100 px-4 py-3">
                <p className="text-[11px] text-gray-500">La medida de cocina se escribe debajo de cada ingrediente (ej. «4 líneas», «2 rebanadas», «c/n»). Si la dejas vacía, el recetario usa la cantidad.</p>
                <label className="block">
                  <span className="text-[11px] uppercase tracking-wide text-gray-500">Preparación (un paso por línea)</span>
                  <textarea value={fichaTexto.pasos} onChange={(e) => setFichaTexto((f) => ({ ...f, pasos: e.target.value }))} rows={6}
                    placeholder={"Lavar y cortar la fruta.\nLicuar con el agua y el azúcar.\nServir en vaso con hielo."}
                    className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-[11px] uppercase tracking-wide text-gray-500">Recomendaciones</span>
                    <textarea value={fichaTexto.recomendaciones} onChange={(e) => setFichaTexto((f) => ({ ...f, recomendaciones: e.target.value }))} rows={3}
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
                  </label>
                  <label className="block">
                    <span className="text-[11px] uppercase tracking-wide text-gray-500">Vida útil</span>
                    <textarea value={fichaTexto.vidaUtil} onChange={(e) => setFichaTexto((f) => ({ ...f, vidaUtil: e.target.value }))} rows={3}
                      placeholder="ej. Se prepara al momento del pedido."
                      className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
                  </label>
                </div>
              </div>
            )}
          </div>

          {prod && (
            <div className="rounded-xl border border-gray-200 px-4 py-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-gray-900">Producción: ¿cuántas bandejas?</span>
                <input type="number" min="0" step="any" value={bandejas} onChange={(e) => setBandejas(e.target.value)} aria-label="Bandejas a producir"
                  className="w-20 border border-gray-300 rounded-lg px-2 py-1 text-sm text-right" />
                <span className="text-xs text-gray-500">= {gramos(prod.masa)} g de masa{Number(piezas) > 0 && nBandejas > 0 ? ` · ${gramos(nBandejas * Number(piezas))} piezas` : ""}</span>
              </div>
              <table className="w-full text-xs">
                <tbody>
                  {prod.lineas.map((l, k) => (
                    <tr key={k} className="border-t border-gray-100">
                      <td className="py-1 text-gray-800">{l.nombre}</td>
                      <td className="py-1 text-right tabular-nums font-medium text-gray-900">{gramos(l.cantidad)} {l.unidad}</td>
                      <td className="py-1 pl-3 w-16 text-right text-gray-400">{l.pct !== null ? `${l.pct}%` : "fijo"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[11px] text-gray-400">Solo para pesar: cambiar las bandejas no cambia la receta ni se guarda.</p>
            </div>
          )}

          <div className="rounded-xl bg-primary-50/60 border border-primary-100 px-4 py-3 grid gap-3 sm:grid-cols-2 text-sm">
            <div>
              <div className="text-[11px] uppercase tracking-wide text-gray-500">Ingredientes</div>
              <div className="font-semibold tabular-nums text-gray-900">{soles4(c.total)}</div>
              <div className="text-[11px] text-gray-500">{(c.kilos * 1000).toLocaleString("es-PE", { maximumFractionDigits: 0 })} g de mezcla</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wide text-gray-500">Costo por {unidadCosto}</div>
              <div className="text-lg font-semibold tabular-nums text-primary">{c.costo !== null ? soles4(c.costo) : "—"}</div>
              {tipo === "preparacion" && c.costo !== null && (
                pan && Number(pesoMasa) > 0 ? (
                  <div className="text-[11px] text-gray-500">
                    1 bandeja = {soles4((c.costo * Number(pesoMasa)) / 1000)}
                    {Number(piezas) > 0 && <> · 1 pieza = {soles4((c.costo * Number(pesoMasa)) / 1000 / Number(piezas))}</>}
                  </div>
                ) : (
                  <div className="text-[11px] text-gray-500">500 g = {soles4(c.costo / 2)}</div>
                )
              )}
            </div>
          </div>
          {sede !== "cafeterias" && sug && c.costo !== null && (
            <RutaPreciosAtelier costo={c.costo} interno={ruta(precios?.interno, sug.interno)} carta={ruta(precios?.carta, sug.carta)} b2b={rutaB2B(precios?.b2bByte, precios?.b2b, sug.b2b)}
              editables={{ interno: !!precios?.cartaRef || !!b2bRef, carta: !!precios?.cartaRef, b2b: !!b2bRef }}
              alPublico={!!(precios?.carta && precios.carta > 0)}
              aB2B={!!precios?.b2bByte || !!(precios?.b2b && precios.b2b > 0)}
              alcance={precios?.alcance ?? null}
              onAlcance={b2bRef ? async (al) => {
                const r = await guardarAlcanceVenta({ ref: b2bRef, ...al });
                if (!r.ok) return r.error;
                setPrecios((p) => ({ ...p, alcance: al }));
                onPrecioGuardado?.();
                return null;
              } : undefined}
              onGuardar={async (campo, precio) => {
                const r = await guardarPrecioVenta({ campo, precio, cartaRef: precios?.cartaRef ?? null, b2bRef });
                if (!r.ok) return r.error;
                setPrecios((p) => ({ ...p, [campo]: precio }));
                onPrecioGuardado?.();
                return null;
              }} />
          )}
          {sede === "cafeterias" && tipo === "producto" && c.costo !== null && c.costo > 0 && c.faltantes.length === 0 && (
            <RutaPreciosCafeteria costo={c.costo}
              carta={precios?.carta && precios.carta > 0 ? { valor: precios.carta, sugerido: false } : { valor: sugeridoCafeteria(c.costo), sugerido: true }}
              meta={metaCafeteria} grand={grand} llevar={vasosLlevar} avisoSinCarta={!precios?.cartaRef}
              onGuardar={precios?.cartaRef ? async (_campo, precio) => {
                const r = await guardarPrecioVenta({ campo: "carta", precio, cartaRef: precios.cartaRef ?? null });
                if (!r.ok) return r.error;
                setPrecios((p) => ({ ...p, carta: precio }));
                onPrecioGuardado?.();
                return null;
              } : undefined} />
          )}
          {c.faltantes.length > 0 && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Sin precio: {c.faltantes.join(", ")}. Elige cada uno de la lista (o quítalo) para poder guardar.
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            {borrador.id !== null && (
              <button onClick={() => void borrar()} disabled={!!busy}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg disabled:opacity-50">
                {busy === "borrando" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : excel ? <RotateCcw className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                {excel ? "Volver a la original" : "Borrar receta"}
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={onCerrar} disabled={!!busy} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-lg disabled:opacity-50">Cancelar</button>
            <button onClick={() => void guardar()} disabled={!!busy || c.costo === null || c.costo < 0 || c.faltantes.length > 0 || !nombre.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary-light rounded-lg disabled:opacity-50">
              {busy === "guardando" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Guardar receta
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
