"use client";

/** Armar o corregir una cotización. El precio lo calcula el servidor cada vez que cambia el combo. */

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bookmark, Loader2, Plus, Trash2 } from "lucide-react";
import {
  calcularCotizacion, getFormularioCotizador, guardarCotizacion, guardarPlantilla, quitarPlantilla,
  type Plantilla, type ProductoLista,
} from "@/app/actions/cotizador";
import type { VistaCalculo, VistaCotizacion } from "@/lib/cotizador/vista";
import { soles } from "@/lib/cotizador/mensaje";
import { useToast } from "@/components/toast-provider";
import { getToday } from "@/lib/utils";
import { Avisos, CAMPO, Campo, Linea, PRINCIPAL, rangoSoles, SECUNDARIO, SelectorProductosCarta, Tarjeta } from "./piezas";
import { CamposCargos, cargosListos, escribirCargos, faltaCargo, LineasCargos, NotaMargen, type CargosEscritos } from "./cargos";
import { InternoVista } from "./interno-vista";

type Parte = { clave: number; nombre: string; unidades: number; refs: string[] };
let siguiente = 1;
const parte = (nombre = "", unidades = 1, refs: string[] = []): Parte => ({ clave: siguiente++, nombre, unidades, refs });
type Base = Awaited<ReturnType<typeof getFormularioCotizador>>;

export function FormularioCotizacion({ sede, origen, duplicar, onListo, onVolver }: {
  /** null = Grupo: se elige aquí. */
  sede: string | null;
  origen: VistaCotizacion | null;
  duplicar: boolean;
  onListo: (c: VistaCotizacion) => void;
  onVolver: () => void;
}) {
  const { showToast } = useToast();
  const editando = origen && !duplicar ? origen : null;
  const [base, setBase] = useState<Base | null>(null);
  const [laSede, setLaSede] = useState(origen?.sede ?? sede ?? "fonavi");
  const [cliente, setCliente] = useState(origen?.cliente ?? "");
  const [contacto, setContacto] = useState(origen?.contacto ?? "");
  const [fecha, setFecha] = useState(editando?.fechaEvento ?? "");
  const [hora, setHora] = useState(origen?.hora ?? "");
  const [personas, setPersonas] = useState(origen ? String(origen.personas) : "");
  const [partes, setPartes] = useState<Parte[]>(() => origen ? origen.partes.map((p) => parte(p.nombre, p.unidades, p.opciones.map((o) => o.ref))) : [parte("Principal"), parte("Bebida"), parte("Postre")]);
  const [precio, setPrecio] = useState(editando && (editando.colaborador ? editando.colaborador.porcentaje === null : editando.precio !== editando.sugerido) ? String(editando.precio) : "");
  // null = sin beneficio. Al duplicar no se arrastra: es para un caso puntual.
  const [colaborador, setColaborador] = useState<string | null>(editando?.colaborador?.nombre ?? null);
  const [cargos, setCargos] = useState<CargosEscritos>(() => escribirCargos(origen?.cargos));
  const [nota, setNota] = useState(editando?.solicitudNota ?? "");
  const [calculo, setCalculo] = useState<VistaCalculo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [calculando, setCalculando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [nombrePlantilla, setNombrePlantilla] = useState<string | null>(null);
  const turno = useRef(0);

  async function recargar() { setBase(await getFormularioCotizador()); }
  useEffect(() => {
    let vivo = true;
    void getFormularioCotizador().then((b) => { if (vivo) setBase(b); });
    return () => { vivo = false; };
  }, []);

  const productos: ProductoLista[] = base?.ok ? base.productos : [];
  // Las partes que se dejan vacías no cuentan: el formulario abre con tres de ejemplo.
  const llenas = useMemo(() => partes.filter((p) => p.refs.length > 0).map(({ nombre, unidades, refs }) => ({ nombre, unidades, refs })), [partes]);
  const n = Number(personas);
  const listo = llenas.length > 0 && llenas.every((p) => p.nombre.trim()) && !!fecha && Number.isInteger(n) && n > 0;
  const precioNum = precio.trim() ? Number(precio.replace(",", ".")) : null;
  const pedido = listo ? JSON.stringify({ fechaEvento: fecha, personas: n, partes: llenas, precio: precioNum, beneficio: colaborador !== null, cargos: cargosListos(cargos) }) : null;

  useEffect(() => {
    const mio = ++turno.current;
    if (!pedido) return;
    const t = setTimeout(async () => {
      setCalculando(true);
      const r = await calcularCotizacion(JSON.parse(pedido)).catch(() => ({ ok: false as const, error: "No pude calcular. Revisa tu internet y reintenta." }));
      if (mio !== turno.current) return; // ya se cambió algo: llega otro cálculo
      setCalculando(false);
      if (r.ok) { setCalculo(r.calculo); setError(null); } else { setCalculo(null); setError(r.error); }
    }, 450);
    return () => clearTimeout(t);
  }, [pedido]);

  const cambiar = (clave: number, x: Partial<Parte>) => setPartes((ps) => ps.map((p) => (p.clave === clave ? { ...p, ...x } : p)));
  const usarPlantilla = (p: Plantilla) => setPartes(p.partes.map((x) => parte(x.nombre, x.unidades, x.refs)));

  async function guardar(pedirAprobacion: boolean) {
    setGuardando(true);
    const r = await guardarCotizacion({
      sede: laSede, cliente, contacto: contacto || null, fechaEvento: fecha, hora: hora || null, personas: n, partes: llenas, precio: precioNum, colaborador, cargos: cargosListos(cargos),
      id: editando?.id ?? null, version: editando?.version, pedirAprobacion, nota,
    }).catch(() => ({ ok: false as const, error: "No pude guardar. Revisa tu internet y reintenta." }));
    setGuardando(false);
    if (!r.ok) { showToast(r.error, "error"); return; }
    showToast(r.cotizacion.estado === "por_aprobar" ? "Enviada a Jahnn para aprobar" : "Cotización guardada");
    onListo(r.cotizacion);
  }

  async function guardarComoPlantilla() {
    const r = await guardarPlantilla(nombrePlantilla ?? "", llenas);
    if (!r.ok) { showToast(r.error, "error"); return; }
    setNombrePlantilla(null);
    showToast("Plantilla guardada");
    await recargar();
  }

  async function borrarPlantilla(p: Plantilla) {
    if (!window.confirm(`¿Quitar la plantilla «${p.nombre}»?`)) return;
    const r = await quitarPlantilla(p.id);
    if (!r.ok) { showToast(r.error, "error"); return; }
    await recargar();
  }

  const mes = fecha ? Number(fecha.slice(5, 7)) : null;
  // La dirección ve si decide por la respuesta del servidor al guardar; aquí solo se muestra el botón que toca.
  const sinMonto = faltaCargo(cargos);
  const bajo = calculo?.necesitaAprobacion ?? false;
  const visible = pedido ? calculo : null;
  // El precio de partida: el del beneficio si está marcado; si no, el sugerido. Escribir otro lo reemplaza.
  const partida = visible ? (colaborador !== null ? visible.precioColaborador ?? null : visible.sugerido) : null;

  if (base && !base.ok) {
    return <div className="space-y-4"><Volver onClick={onVolver} /><Tarjeta><p className="text-center text-sm text-gray-600">{base.error}</p></Tarjeta></div>;
  }
  return (
    <div className="space-y-4">
      <Volver onClick={onVolver} />
      <h1 className="text-xl font-bold text-gray-900">{editando ? `Cambiar ${editando.numero}` : duplicar ? "Nueva cotización parecida" : "Nueva cotización"}</h1>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="min-w-0 space-y-4">
          <Tarjeta titulo="El grupo">
            <div className="grid grid-cols-2 gap-3">
              {!sede && (
                <div className="col-span-2">
                  <Campo etiqueta="Sede">
                    <select value={laSede} disabled={!!editando} onChange={(e) => setLaSede(e.target.value)} className={CAMPO}><option value="fonavi">Fonavi</option><option value="centro">Centro</option></select>
                  </Campo>
                </div>
              )}
              <div className="col-span-2 sm:col-span-1"><Campo etiqueta="Cliente"><input value={cliente} maxLength={100} onChange={(e) => setCliente(e.target.value)} className={CAMPO} placeholder="Persona o empresa" /></Campo></div>
              <div className="col-span-2 sm:col-span-1"><Campo etiqueta="Contacto (opcional)"><input value={contacto} maxLength={100} onChange={(e) => setContacto(e.target.value)} className={CAMPO} placeholder="Celular o correo" /></Campo></div>
              <Campo etiqueta="Fecha del evento"><input type="date" value={fecha} min={getToday()} onChange={(e) => setFecha(e.target.value)} className={CAMPO} /></Campo>
              <Campo etiqueta="Hora (si ya la sabes)"><input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={CAMPO} /></Campo>
              <Campo etiqueta="Personas"><input type="number" inputMode="numeric" min={1} max={2000} value={personas} onChange={(e) => setPersonas(e.target.value)} className={CAMPO} placeholder="15" /></Campo>
            </div>
          </Tarjeta>

          <Tarjeta titulo="El combo">
            {!base && <p className="mb-3 text-xs text-gray-500">Cargando la carta…</p>}
            {base?.ok && base.plantillas.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-gray-500">Plantillas:</span>
                {base.plantillas.map((p) => (
                  <span key={p.id} className="inline-flex items-center rounded-full border border-gray-300 text-xs font-medium text-gray-700">
                    <button type="button" onClick={() => usarPlantilla(p)} className="py-1.5 pl-3 pr-2 hover:text-primary">{p.nombre}</button>
                    {p.propia && <button type="button" onClick={() => void borrarPlantilla(p)} className="py-1.5 pr-2.5 text-gray-400 hover:text-red-600" aria-label={`Quitar la plantilla ${p.nombre}`}><Trash2 className="h-3.5 w-3.5" /></button>}
                  </span>
                ))}
              </div>
            )}
            <div className="space-y-4">
              {partes.map((p, i) => (
                <div key={p.clave} className="rounded-lg border border-gray-200 p-3">
                  <div className="mb-2 flex items-end gap-2">
                    <div className="min-w-0 flex-1"><Campo etiqueta={`Parte ${i + 1}`}><input value={p.nombre} maxLength={40} onChange={(e) => cambiar(p.clave, { nombre: e.target.value })} className={`${CAMPO} font-semibold`} placeholder="Ej. Bebida" /></Campo></div>
                    <div className="w-24 shrink-0"><Campo etiqueta="Por persona"><input type="number" inputMode="numeric" min={1} max={20} value={p.unidades} onChange={(e) => cambiar(p.clave, { unidades: Math.min(20, Math.max(1, Math.trunc(Number(e.target.value)) || 1)) })} className={CAMPO} /></Campo></div>
                    <button type="button" onClick={() => setPartes((ps) => ps.filter((x) => x.clave !== p.clave))} disabled={partes.length === 1} className="rounded-lg p-2.5 text-gray-400 hover:text-red-600 disabled:opacity-30" aria-label={`Quitar la parte ${p.nombre || i + 1}`}><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <SelectorProductosCarta productos={productos} refs={p.refs} mes={mes} onChange={(refs) => cambiar(p.clave, { refs })} etiqueta={`Buscar productos para ${p.nombre || `la parte ${i + 1}`}`} />
                  {base?.ok && base.atajos.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {base.atajos.map((a) => {
                        const faltan = a.refs.filter((r) => !p.refs.includes(r) && productos.some((x) => x.ref === r));
                        return <button key={a.nombre} type="button" disabled={faltan.length === 0} onClick={() => cambiar(p.clave, { refs: [...p.refs, ...faltan] })} className="inline-flex items-center gap-1 rounded-full border border-dashed border-primary-200 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary-50 disabled:opacity-40"><Plus className="h-3 w-3" />{a.nombre}</button>;
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {partes.length < 10 && <button type="button" onClick={() => setPartes((ps) => [...ps, parte()])} className={SECUNDARIO}><Plus className="h-4 w-4" />Otra parte</button>}
              {llenas.length > 0 && nombrePlantilla === null && <button type="button" onClick={() => setNombrePlantilla("")} className={SECUNDARIO}><Bookmark className="h-4 w-4" />Guardar como plantilla</button>}
            </div>
            {nombrePlantilla !== null && (
              <div className="mt-3 flex gap-2">
                <input autoFocus value={nombrePlantilla} maxLength={60} onChange={(e) => setNombrePlantilla(e.target.value)} placeholder="Nombre de la plantilla" aria-label="Nombre de la plantilla" className={CAMPO} />
                <button type="button" onClick={() => void guardarComoPlantilla()} className={PRINCIPAL}>Guardar</button>
                <button type="button" onClick={() => setNombrePlantilla(null)} className={SECUNDARIO}>Cancelar</button>
              </div>
            )}
          </Tarjeta>
          <CamposCargos valor={cargos} onChange={setCargos} conPersonas />
        </div>

        <div className="space-y-4 lg:sticky lg:top-6">
          <Tarjeta titulo="El precio" accion={calculando ? <Loader2 className="h-4 w-4 animate-spin text-gray-400" /> : undefined}>
            {base?.ok && (
              <div className="mb-3 rounded-lg border border-gray-200 p-3">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-gray-900">
                  <input type="checkbox" checked={colaborador !== null} onChange={(e) => setColaborador(e.target.checked ? "" : null)} className="mt-0.5 h-4 w-4 accent-primary" />
                  <span><b className="font-semibold">Beneficio de colaborador ({base.descuentoColaborador}%)</b><span className="block text-xs text-gray-500">Reemplaza al descuento de grupo. Siempre lo aprueba Jahnn.</span></span>
                </label>
                {colaborador !== null && <div className="mt-3"><Campo etiqueta="Nombre del colaborador"><input value={colaborador} maxLength={100} onChange={(e) => setColaborador(e.target.value)} className={CAMPO} placeholder="Quién recibe el beneficio" /></Campo></div>}
              </div>
            )}
            {!pedido && <p className="text-sm text-gray-500">Pon la fecha, las personas y al menos un producto para ver el precio.</p>}
            {pedido && error && <p className="text-sm text-red-700">{error}</p>}
            {pedido && !error && !calculo && <p className="text-sm text-gray-500">Calculando…</p>}
            {pedido && (
              <div className="mb-3">
                <Campo etiqueta="Cambiar el precio por persona (S/)">
                  <input inputMode="decimal" value={precio} onChange={(e) => setPrecio(e.target.value)} placeholder={partida !== null ? partida.toFixed(2) : "Escribe un precio"} className={CAMPO} />
                </Campo>
                {(partida !== null || precio.trim() !== "") && (
                  <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Precios para elegir">
                    <OpcionPrecio activo={precioNum === null} onClick={() => setPrecio("")}>{colaborador !== null ? "Con beneficio" : "Sugerido"}{partida !== null ? ` ${soles(partida)}` : ""}</OpcionPrecio>
                    {visible && visible.minimo !== null && partida !== null && visible.minimo < partida && (
                      <OpcionPrecio activo={precioNum === visible.minimo} onClick={() => setPrecio(String(visible.minimo))}>Mínimo {soles(visible.minimo)}</OpcionPrecio>
                    )}
                  </div>
                )}
              </div>
            )}
            {visible && !error && (
              <div className={calculando ? "opacity-60" : ""}>
                <div className="rounded-xl bg-primary p-4 text-white">
                  <div className="text-xs text-white/75">Precio por persona</div>
                  <div className="text-3xl font-bold tabular-nums">{soles(visible.precio)}</div>
                  <div className="mt-1 text-sm">Total: <b className="tabular-nums">{soles(visible.total)}</b> <span className="text-white/75">con IGV incluido</span></div>
                </div>
                {visible.lineasCargos.length > 0 && <div className="mt-3 divide-y divide-gray-100 rounded-lg border border-gray-200 px-3"><LineasCargos lineas={[{ nombre: "Combo", cantidad: n, unitario: visible.precio, subtotal: visible.totalCombo }, ...visible.lineasCargos]} /></div>}
                <div className="mt-3 divide-y divide-gray-100">
                  <Linea k="Precio regular" v={rangoSoles(visible.regularMin, visible.regularMax)} />
                  <Linea k="Precio sugerido" v={soles(visible.sugerido)} fuerte />
                  <Linea k="Precio mínimo" v={visible.minimo === null ? "sin calcular" : soles(visible.minimo)} />
                  <Linea k="Descuento" v={visible.descuentoTexto} />
                  <Linea k="Combinaciones" v={visible.combinaciones} />
                </div>
                {visible.minimo !== null && visible.precio < visible.minimo && <p className="mt-2 text-xs font-medium text-red-700">Está por debajo del precio mínimo.</p>}
                {bajo && !visible.interno && <p className="mt-2 text-xs font-medium text-amber-800">Este precio necesita el visto bueno de Jahnn.</p>}
                <div className="mt-3"><Avisos avisos={visible.avisos} /></div>
              </div>
            )}
          </Tarjeta>
          {visible && !error && visible.interno && <InternoVista interno={visible.interno} personas={n} nota={visible.lineasCargos.length > 0 ? <NotaMargen /> : null} />}
          {visible && !error && (
            <div className="space-y-2">
              {bajo && !visible.interno && <Campo etiqueta={colaborador === null ? "¿Por qué conviene este precio? (la lee Jahnn)" : "¿Para qué ocasión es? (la lee Jahnn)"}><textarea value={nota} maxLength={300} rows={2} onChange={(e) => setNota(e.target.value)} className={CAMPO} /></Campo>}
              <BotonGuardar bajo={bajo} direccion={!!visible.interno} ocupado={guardando || calculando || !cliente.trim() || colaborador?.trim() === "" || !!sinMonto} onGuardar={guardar} />
              {!cliente.trim() && <p className="text-center text-xs text-gray-500">Falta el nombre del cliente.</p>}
              {colaborador?.trim() === "" && <p className="text-center text-xs text-gray-500">Falta el nombre del colaborador.</p>}
              {sinMonto && <p className="text-center text-xs text-gray-500">{sinMonto}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const OpcionPrecio = ({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" aria-pressed={activo} onClick={onClick} className={`rounded-full border px-3 py-1.5 text-xs font-medium tabular-nums ${activo ? "border-primary bg-primary text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"}`}>{children}</button>
);

function BotonGuardar({ bajo, direccion, ocupado, onGuardar }: { bajo: boolean; direccion: boolean; ocupado: boolean; onGuardar: (pedir: boolean) => void }) {
  // Bajo el sugerido o con beneficio: la administradora pide aprobación. En dirección el servidor decide: a Jahnn se la guarda aprobada
  // y a los demás se la manda a él.
  const texto = bajo ? (direccion ? "Guardar con este precio" : "Pedir aprobación") : "Guardar y ver mensaje";
  return <button type="button" disabled={ocupado} onClick={() => onGuardar(bajo)} className={`${PRINCIPAL} w-full`}>{texto}</button>;
}

const Volver = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-primary"><ArrowLeft className="h-4 w-4" />Cotizaciones</button>
);
