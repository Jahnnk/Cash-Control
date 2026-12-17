"use client";

/**
 * Grupo → Insumos → «Precios por revisar» (pedido de Jahnn, 17-dic-2026). La receta contra el precio TÍPICO de las
 * compras reales (Control de Caja): un pico de una semana no avisa; un precio que se queda, sí, y solo si mueve
 * S/ 20 o más al mes. Dos botones: «Actualizar receta» (el precio típico pasa a la receta) o «Es temporal» (no avisa
 * por 4 semanas). Solo Jahnn cambia el precio. Plegado, con el resumen visible. Motor: lib/precios-por-revisar.ts.
 */

import { useEffect, useRef, useState } from "react";
import type { FichaInsumo } from "@/app/actions/insumos";
import { marcarPrecioTemporal } from "@/app/actions/precios-por-revisar";
import {
  DIAS_TEMPORAL, MARGEN_PCT, MINIMO_SOLES_MES, VENTANA_DIAS, type PrecioPorRevisar, type ResultadoRevision,
} from "@/lib/precios-por-revisar";
import type { AccionesFicha } from "./ficha";
import { fechaCorta, soles, solesRedondo } from "./piezas";

const clave = (i: { origen: string; sku: string }) => `${i.origen}|${i.sku.trim().toUpperCase()}`;
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const conSigno = (n: number) => `${n >= 0 ? "+" : "−"}${solesRedondo(Math.abs(n))}`;

export function PreciosPorRevisar({ revision, insumos, acciones }: { revision: ResultadoRevision; insumos: FichaInsumo[]; acciones: AccionesFicha }) {
  const [lista, setLista] = useState(revision.lista);
  const [temporales, setTemporales] = useState(revision.temporales);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  // Plegado como toda sección nueva; el aviso del Inicio llega con ?ver=precios y lo abre.
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && new URLSearchParams(window.location.search).get("ver") === "precios") {
      ref.current.open = true;
      ref.current.scrollIntoView({ block: "start" });
    }
  }, []);

  const total = lista.reduce((t, x) => t + x.impactoMes, 0);
  const ficha = (x: PrecioPorRevisar) => insumos.find((i) => clave(i) === clave(x)) ?? null;

  const actualizar = async (x: PrecioPorRevisar) => {
    const i = ficha(x);
    if (!i) { setError("No encontré ese insumo en la lista."); return; }
    setOcupado(clave(x)); setError(null);
    // Si hoy su pareja de la otra lista tiene el mismo precio, se actualizan las dos (como en la ficha).
    const ambos = !!i.pareja && Math.abs(i.pareja.precio - i.precio) < 1e-9;
    const e = await acciones.guardarPrecio(i, r4(x.tipico), ambos);
    setOcupado(null);
    if (e) { setError(e); return; }
    setLista((l) => l.filter((y) => clave(y) !== clave(x)));
    setHecho(`${x.nombre}: la receta ya usa ${soles(r4(x.tipico))} por ${x.unidad}.`);
  };

  const temporal = async (x: PrecioPorRevisar, si: boolean) => {
    setOcupado(clave(x)); setError(null);
    const r = await marcarPrecioTemporal({ origen: x.origen, sku: x.sku, precio: x.tipico, temporal: si });
    setOcupado(null);
    if (!r.ok) { setError(r.error); return; }
    if (si && r.hasta) {
      setLista((l) => l.filter((y) => clave(y) !== clave(x)));
      setTemporales((t) => [...t, { ...x, hasta: r.hasta! }]);
      setHecho(`${x.nombre}: no avisa hasta el ${fechaCorta(r.hasta)}.`);
    } else {
      setTemporales((t) => t.filter((y) => clave(y) !== clave(x)));
      setLista((l) => [...l, x].sort((a, b) => Math.abs(b.impactoMes) - Math.abs(a.impactoMes)));
      setHecho(null);
    }
  };

  return (
    <details ref={ref} id="precios-por-revisar"
      className={`rounded-2xl border px-4 py-3 ${lista.length > 0 ? "border-amber-200 bg-amber-50/40" : "border-gray-200/80 bg-white"}`}>
      <summary className="cursor-pointer text-sm">
        <b>Precios por revisar: {lista.length}</b>
        <span className="text-gray-500">
          {lista.length > 0
            ? ` · la receta está ${total >= 0 ? "por debajo" : "por encima"} de lo que se paga · ${conSigno(total)} al mes`
            : " · las recetas están al día con lo que se compra"}
          {temporales.length > 0 && ` · ${temporales.length} marcados como temporales`}
        </span>
      </summary>
      <div className="mt-2 space-y-3 text-xs leading-relaxed text-gray-700">
        <p className="max-w-4xl">
          Compara el precio de la receta con el <b>precio típico</b> de lo que de verdad se pagó (las compras de Control de Caja):
          el precio del medio de las compras de las últimas {VENTANA_DIAS.fresco / 7} semanas en lo fresco (frutas, verduras, carnes,
          huevos) y de los últimos {VENTANA_DIAS.estable} días en lo demás. Un pico de una semana no lo mueve. Avisa si la
          diferencia pasa {MARGEN_PCT.fresco}% en lo fresco o {MARGEN_PCT.estable}% en lo demás, y mueve {solesRedondo(MINIMO_SOLES_MES)} o
          más al mes. Solo ve los insumos conectados con lo que se compra (abajo, «Conectar productos de proveedores»).
        </p>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800">{error}</p>}
        {hecho && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">{hecho}</p>}
        {lista.length > 0 && (
          <ul className="divide-y divide-amber-100 rounded-xl border border-amber-100 bg-white">
            {lista.map((x) => (
              <li key={clave(x)} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-900">
                    {x.nombre} <span className="text-[11px] font-normal text-gray-400">({x.origen === "Atelier" ? "Atelier" : "cafeterías"}, por {x.unidad})</span>
                  </p>
                  <p className="text-gray-600 tabular-nums">
                    Receta {soles(x.precio)} → se paga {soles(r4(x.tipico))}{" "}
                    <span className={x.diferenciaPct > 0 ? "font-medium text-red-700" : "font-medium text-emerald-700"}>({x.diferenciaPct > 0 ? "+" : ""}{x.diferenciaPct}%)</span>
                    {" "}· <span className={x.impactoMes > 0 ? "text-red-700" : "text-emerald-700"}>{conSigno(x.impactoMes)} al mes</span>
                  </p>
                  <p className="text-[11px] text-gray-400" title={x.compras.map((c) => `${fechaCorta(c.fecha)}: ${soles(c.precio)} (${c.proveedor})`).join("\n")}>
                    {x.compras.length} {x.compras.length === 1 ? "compra" : "compras"}: {x.compras.slice(0, 4).map((c) => `${soles(c.precio)} el ${fechaCorta(c.fecha)}`).join(" · ")}
                    {x.compras.length > 4 ? " · …" : ""}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button type="button" disabled={ocupado !== null} onClick={() => void actualizar(x)}
                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-light disabled:opacity-50">
                    Actualizar receta a {soles(r4(x.tipico))}
                  </button>
                  <button type="button" disabled={ocupado !== null} onClick={() => void temporal(x, true)}
                    title={`No avisa de este insumo por ${DIAS_TEMPORAL / 7} semanas.`}
                    className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                    Es temporal
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {temporales.length > 0 && (
          <div className="text-gray-500">
            <p className="font-medium">Marcados como temporales (vuelven a avisar al vencer, si el precio sigue igual):</p>
            <ul className="mt-1 space-y-0.5">
              {temporales.map((x) => (
                <li key={clave(x)}>
                  {x.nombre} ({x.diferenciaPct > 0 ? "+" : ""}{x.diferenciaPct}%) · hasta el {fechaCorta(x.hasta)} ·{" "}
                  <button type="button" disabled={ocupado !== null} onClick={() => void temporal(x, false)} className="font-medium text-primary">Volver a avisar</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}
