"use client";

/**
 * Objetivos mensuales · «Editar»: un solo formulario con todo lo que se puede cambiar de una sede en un mes
 * (27-dic-2026). Antes de guardar muestra el valor anterior y el nuevo. Usa las mismas acciones y permisos de siempre:
 *   · Venta del mes completo del año pasado: solo cambia la comparación.
 *   · Meta de venta: es la MISMA del bono; el presupuesto en borrador de ese mes toma la nueva venta.
 *   · EBITDA objetivo, margen bruto y utilidad neta (esta no se guarda sola: mueve el EBITDA, utilidad + impuestos).
 *   · Presupuesto por categoría: su ventana de siempre.
 */

import { useEffect, useState } from "react";
import { Wallet, X } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import type { CeldaMetaVentas } from "@/app/actions/metas-empresa";
import { guardarMetasVentasPlan } from "@/app/actions/metas-ventas-plan";
import { guardarMetaMargenBruto, guardarMetasEbitda, guardarVentaAnioPasado, type EbitdaMes } from "@/app/actions/objetivos";
import type { CeldaPresupuesto } from "@/app/actions/objetivos-presupuesto";
import type { ComparacionVentas } from "@/lib/comparacion-ventas";
import { aumentoContra, metaDesdeAumento } from "@/lib/metas-avance";
import { cambiosDelMes, leerNumero, textoDe, type Campo, type CambioMes, type Escrito } from "@/lib/objetivos-editar";
import { ebitdaEsperado } from "@/lib/objetivos-tarjeta";
import { ContraRitmo } from "./comparacion-ventas";
import { nombreMes, pct1, soles2 } from "./objetivos-formato";
import { ModalPresupuestoCelda } from "./presupuesto-celda";

const r1 = (n: number) => Math.round(n * 10) / 10;

export function EditarMes({ c, sede, businessId, k, contra, e, pres, mesActual, onCerrar, onGuardado }: {
  c: CeldaMetaVentas; sede: string; businessId: number; k: ComparacionVentas; contra: string; e: EbitdaMes;
  pres?: CeldaPresupuesto; mesActual: string; onCerrar: () => void; onGuardado: () => void;
}) {
  const { showToast } = useToast();
  const p = c.anioPasado;
  const [anio, anioPasado] = [c.mes.slice(0, 4), p.mes.slice(0, 4)];
  const guardado: Record<Campo, number | null> = { venta: p.vendido, meta: c.meta, ebitda: e.meta, margen: e.margenMeta };
  const [escrito, setEscrito] = useState<Escrito>(() => ({
    venta: textoDe("venta", p.vendido), meta: textoDe("meta", c.meta), ebitda: textoDe("ebitda", e.meta), margen: textoDe("margen", e.margenMeta),
  }));
  // El % contra el año pasado y la utilidad neta no se guardan: calculan la meta y el EBITDA objetivo.
  const base = k.tipo === "mes" || k.tipo === "mismos_dias" || k.tipo === "ritmo" ? k.base : null;
  // Aunque la pantalla compare con otro mes, aquí se dice contra qué ritmo se mide la sede.
  const ritmo = c.comparacion?.tipo === "ritmo" ? c.comparacion : null;
  const impuestos = e.impuestosPct;
  const pctDe = (meta: string) => { const x = aumentoContra(leerNumero(meta), base); return x === null ? "" : r1(x).toFixed(1); };
  const utilidadDe = (ebitda: string) => { const x = leerNumero(ebitda); return x === null || impuestos === null ? "" : r1(x - impuestos).toFixed(1); };
  const [pct, setPct] = useState(() => pctDe(textoDe("meta", c.meta)));
  const [utilidad, setUtilidad] = useState(() => utilidadDe(textoDe("ebitda", e.meta)));
  const [guardando, setGuardando] = useState(false);
  const [presupuesto, setPresupuesto] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const abierto = c.mes >= mesActual;
  const conVenta = p.mes < mesActual;
  const { cambios, errores } = cambiosDelMes(guardado, escrito);
  const poner = (campo: Campo, v: string | null) => { setAviso(null); setEscrito((x) => ({ ...x, [campo]: v })); };

  // Lo que saldría con lo escrito (antes de guardar).
  const metaNueva = escrito.meta === null ? null : leerNumero(escrito.meta);
  const esperado = pres ? ebitdaEsperado(metaNueva, pres.lineasEbitda, escrito.ebitda === null ? null : leerNumero(escrito.ebitda)) : null;

  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => { if (ev.key === "Escape" && !guardando && !presupuesto) onCerrar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [guardando, presupuesto, onCerrar]);

  const NOMBRE: Record<Campo, string> = {
    venta: `Venta del mes completo de ${anioPasado}`, meta: `Meta de venta ${anio}`, ebitda: "EBITDA objetivo", margen: "Margen bruto objetivo",
  };
  const valor = (campo: Campo, n: number | null) => {
    if (n === null) return campo === "venta" ? (p.byte !== null ? `${soles2(p.byte)} (valor del sistema)` : "sin venta") : campo === "meta" && businessId !== 1 && c.fuente === "escrita" ? "sin meta escrita (promedio de 3 meses)" : "sin meta";
    return campo === "venta" || campo === "meta" ? soles2(n) : pct1(n);
  };

  async function guardarUno(x: CambioMes): Promise<{ ok: true; extra?: string } | { ok: false; error: string }> {
    if (x.campo === "venta") return guardarVentaAnioPasado(businessId, p.mes, x.ahora);
    if (x.campo === "ebitda") return guardarMetasEbitda([{ businessId, mes: c.mes, pct: x.ahora! }]);
    if (x.campo === "margen") return guardarMetaMargenBruto(businessId, c.mes, x.ahora!);
    const r = await guardarMetasVentasPlan([{ businessId, month: c.mes, meta: x.ahora }]);
    if (!r.ok) return r;
    return { ok: true, extra: r.presupuestosAprobados.length > 0
      ? " El presupuesto aprobado sigue con la venta anterior: vuelve a aprobarlo en «Gastos del mes»."
      : r.presupuestosSincronizados > 0 ? " El presupuesto en borrador ya usa esta meta." : "" };
  }

  async function guardar() {
    if (!cambios.length || errores.length || guardando) return;
    setGuardando(true);
    const hechos: string[] = [];
    let extra = "";
    for (const x of cambios) {
      const r = await guardarUno(x).catch(() => ({ ok: false as const, error: "No se pudo guardar. Revisa tu conexión." }));
      if (!r.ok) {
        // Lo anterior ya quedó guardado: se dice, para no dar por perdido ni por hecho lo que no es.
        const mensaje = `${NOMBRE[x.campo]}: ${r.error}${hechos.length ? ` Sí se guardó: ${hechos.join(", ")}.` : ""}`;
        setGuardando(false);
        setAviso(mensaje);
        showToast(mensaje, "error");
        if (hechos.length) onGuardado();
        return;
      }
      hechos.push(NOMBRE[x.campo]);
      if ("extra" in r && r.extra) extra = r.extra;
    }
    setGuardando(false);
    showToast(`${sede} · ${nombreMes(c.mes)}: guardado.${extra}`, "success");
    onGuardado();
    onCerrar();
  }

  if (presupuesto) {
    return <ModalPresupuestoCelda businessId={businessId} mes={c.mes} onCerrar={() => setPresupuesto(false)}
      onGuardado={() => { setPresupuesto(false); onGuardado(); }} />;
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-3" onClick={() => { if (!guardando) onCerrar(); }}>
      <form role="dialog" aria-modal="true" aria-label={`Editar ${sede} ${nombreMes(c.mes)} ${anio}`} onClick={(ev) => ev.stopPropagation()}
        onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold text-gray-900">Editar · {sede} · {nombreMes(c.mes)} {anio}</h2>
          <button type="button" onClick={onCerrar} disabled={guardando} aria-label="Cerrar" className="rounded p-1 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>

        <div className="space-y-4">
          {conVenta && (
            <Casilla nombre={NOMBRE.venta} unidad="S/" valor={escrito.venta ?? textoDe("venta", p.byte)} autoFocus={!abierto} onCambio={(v) => poner("venta", v)}
              ayuda={ritmo ? <>Reparto estimado. No sirve para medir el crecimiento.</> : <>{nombreMes(p.mes)}, todos los días del mes. Solo cambia la comparación.{p.byte !== null && <> El sistema tiene {soles2(p.byte)}.</>}</>}>
              {p.aMano && p.byte !== null && escrito.venta !== null && <BotonChico onClick={() => poner("venta", null)}>Volver al valor del sistema</BotonChico>}
            </Casilla>
          )}
          {abierto ? (
            <>
              <Casilla nombre={NOMBRE.meta} unidad="S/" valor={escrito.meta ?? ""} autoFocus onCambio={(v) => { poner("meta", v); setPct(pctDe(v)); }}
                ayuda={businessId !== 1 ? "Es la misma meta del bono." : undefined}>
                {/* El mes en curso no ofrece quitarla: el equipo ya está trabajando con esa meta. */}
                {c.fuente === "escrita" && c.mes > mesActual && escrito.meta !== null && (
                  <BotonChico onClick={() => { poner("meta", null); setPct(""); }}>Quitar meta</BotonChico>
                )}
              </Casilla>
              {ritmo && (
                <div className="-mt-2 text-xs text-gray-600" aria-live="polite">
                  <p>Ritmo real de {ritmo.anio}: <b className="tabular-nums text-gray-900">{soles2(ritmo.base)}</b></p>
                  <ContraRitmo ritmo={ritmo} meta={metaNueva} />
                </div>
              )}
              {base !== null && (
                <Casilla nombre={`Aumento contra ${k.tipo === "mismos_dias" ? `los mismos días de ${anioPasado}` : k.tipo === "ritmo" ? `su ritmo de ${k.anio}` : contra.replace(/^en /, "")}`} unidad="%" valor={pct}
                  ayuda="Escribe el % y el sistema calcula la meta."
                  onCambio={(v) => { setPct(v); const n = leerNumero(v); const m = n === null ? null : metaDesdeAumento(base, n); poner("meta", m === null ? "" : textoDe("meta", m)); }} />
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Casilla nombre={NOMBRE.ebitda} unidad="%" valor={escrito.ebitda ?? ""} onCambio={(v) => { poner("ebitda", v); setUtilidad(utilidadDe(v)); }} />
                {e.meta !== null && <Casilla nombre={NOMBRE.margen} unidad="%" valor={escrito.margen ?? ""} onCambio={(v) => poner("margen", v)} />}
                {e.meta !== null && impuestos !== null && (
                  <Casilla nombre="Utilidad neta objetivo" unidad="%" valor={utilidad} ayuda={`Mueve el EBITDA: + ${pct1(impuestos)} de impuestos.`}
                    onCambio={(v) => { setUtilidad(v); const n = leerNumero(v); poner("ebitda", n === null ? "" : textoDe("ebitda", r1(n + impuestos))); }} />
                )}
              </div>
            </>
          ) : <p className="text-xs text-gray-600">Este mes ya terminó: su meta y sus objetivos no se cambian.</p>}
          <button type="button" disabled={cambios.length > 0} onClick={() => setPresupuesto(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 hover:border-[#098B5F] hover:text-[#098B5F] disabled:opacity-50">
            <Wallet className="h-4 w-4" aria-hidden /> Presupuesto por categoría
          </button>
          {cambios.length > 0 && <p className="-mt-3 text-[11px] text-gray-600">Para abrir el presupuesto, primero guarda estos cambios.</p>}
        </div>

        <div className="mt-4 rounded-xl bg-gray-50 p-3 text-sm text-gray-700" aria-live="polite">
          <p className="font-semibold text-gray-900">{cambios.length ? "Se va a guardar" : "Sin cambios"}</p>
          {cambios.map((x) => (
            <p key={x.campo} className="mt-1 tabular-nums">
              {NOMBRE[x.campo]}: <span className="text-gray-500 line-through">{valor(x.campo, x.antes)}</span>{" → "}<b className="text-gray-900">{valor(x.campo, x.ahora)}</b>
            </p>
          ))}
          {cambios.length > 0 && esperado && <p className="mt-1 tabular-nums">EBITDA si se cumple la meta: <b className={esperado.ebitda < 0 ? "text-red-700" : "text-gray-900"}>{soles2(esperado.ebitda)} ({pct1(esperado.pct)})</b> · {esperado.texto}</p>}
          {errores.map((x) => <p key={x} className="mt-1 text-red-700">{x}</p>)}
          {aviso && <p className="mt-1 text-red-700">{aviso}</p>}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onCerrar} disabled={guardando} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700">Cancelar</button>
          <button type="submit" disabled={!cambios.length || errores.length > 0 || guardando}
            className="rounded-lg bg-[#004C40] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{guardando ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </div>
  );
}

function Casilla({ nombre, unidad, valor, onCambio, ayuda, autoFocus, children }: {
  nombre: string; unidad: "S/" | "%"; valor: string; onCambio: (v: string) => void; ayuda?: React.ReactNode; autoFocus?: boolean; children?: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label className="block text-sm font-medium text-gray-900">
        {nombre}
        <span className="mt-1 flex items-center gap-2 font-normal">
          {unidad === "S/" && <span className="text-gray-600">S/</span>}
          <input inputMode="decimal" autoFocus={autoFocus} value={valor} onChange={(ev) => onCambio(ev.target.value)}
            className="w-full min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-base tabular-nums focus:border-[#098B5F] focus:outline-none" />
          {unidad === "%" && <span className="text-gray-600">%</span>}
        </span>
      </label>
      {ayuda && <p className="mt-1 text-xs text-gray-600">{ayuda}</p>}
      {children}
    </div>
  );
}

function BotonChico({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className="mt-1 text-xs font-medium text-[#098B5F] underline">{children}</button>;
}
