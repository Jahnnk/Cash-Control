"use client";

/**
 * Sistema de Dirección → Objetivos mensuales · «Utilidad neta mes a mes» (6-dic-2026): un número por celda (plegada,
 * con resumen). El resto de la pestaña vive en objetivos-client.tsx (7-dic-2026).
 */

import { SeccionDesplegable } from "@/components/productos/ui";
import type { UtilidadMeses, CeldaUtilidad } from "@/app/actions/metas-empresa";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1];
const mesCorto = (mes: string) => `${MESES_CORTOS[Number(mes.slice(5, 7)) - 1]} ${mes.slice(2, 4)}`;
const soles = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
const pct = (n: number | null) => (n === null ? "—" : `${n < 0 ? "−" : ""}${Math.abs(Math.round(n))}%`);

export function SeccionUtilidad({ utilidad }: { utilidad: UtilidadMeses | null | "error" }) {
  const datos = utilidad && utilidad !== "error" ? utilidad : null;
  // Resumen con la sección cerrada: el último mes que tiene cifra en las tres sedes.
  let resumen: React.ReactNode = <span className="text-xs text-gray-400">Cargando…</span>;
  if (utilidad === "error") resumen = <span className="text-xs text-red-600">No se pudo leer la utilidad.</span>;
  if (datos) {
    const i = [...datos.meses.keys()].reverse().find((k) => datos.sedes.every((s) => s.celdas[k].utilidad !== null));
    resumen = i === undefined
      ? <span className="text-xs text-gray-500">Todavía no hay un mes con cifra en las tres sedes.</span>
      : (
        <span className="text-xs text-gray-600 tabular-nums">
          {nombreMes(datos.meses[i])}{datos.sedes.some((s) => s.celdas[i].provisional) ? " (sin cerrar)" : ""}:{" "}
          {datos.sedes.map((s, j) => (
            <span key={s.sede}>{j > 0 && " · "}{s.sede} <b className={(s.celdas[i].utilidad ?? 0) < 0 ? "text-red-700" : "text-gray-900"}>{soles(s.celdas[i].utilidad ?? 0)}</b></span>
          ))}
        </span>
      );
  }
  return (
    <SeccionDesplegable
      titulo="Utilidad neta mes a mes"
      subtitulo="Lo que deja cada sede después de pagar todo: ventas − costos − gastos − impuestos."
      resumen={resumen}
    >
      {!datos ? (
        utilidad === "error" ? <p className="text-sm text-red-600">No se pudo leer la utilidad.</p> : <div className="h-32 rounded-xl bg-gray-50 motion-safe:animate-pulse" />
      ) : (
        <>
          <div className="overflow-x-auto -mx-1">
            <table className="w-full min-w-[36rem] text-sm tabular-nums">
              <thead>
                <tr className="text-xs text-gray-500">
                  <th className="text-left font-medium py-2 px-1">Sede</th>
                  {datos.meses.map((m) => <th key={m} className="text-right font-medium py-2 px-1">{mesCorto(m)}</th>)}
                </tr>
              </thead>
              <tbody>
                {datos.sedes.map((s) => (
                  <tr key={s.sede} className="border-t border-gray-100">
                    <td className="py-2 px-1 font-medium text-gray-900">{s.sede}</td>
                    {s.celdas.map((c, i) => <CeldaU key={i} c={c} />)}
                  </tr>
                ))}
                <tr className="border-t-2 border-gray-200 bg-gray-50/60">
                  <td className="py-2 px-1 font-semibold text-gray-900">Grupo</td>
                  {datos.grupo.map((c, i) => <CeldaU key={i} c={c} negrita />)}
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-3 space-y-1 text-[11px] text-gray-500">
            <p>Debajo de cada monto: el % de lo vendido que se queda como utilidad. En rojo: la sede perdió plata ese mes.</p>
            <p>* Mes sin cerrar en el Excel: la cifra todavía puede cambiar. «—» = faltan datos (pasa el mouse para ver qué falta).</p>
            <p>En el sistema esta cifra también se llama «Ganancia real». No incluye cuotas de deudas, inversión ni ahorro: eso sale de la caja, no de la utilidad.</p>
          </div>
        </>
      )}
    </SeccionDesplegable>
  );
}

function CeldaU({ c, negrita = false }: { c: CeldaUtilidad; negrita?: boolean }) {
  if (c.utilidad === null) {
    return <td className="py-2 px-1 text-right text-gray-300" title={c.sinCifraPorque ?? undefined}>—</td>;
  }
  const negativa = c.utilidad < 0;
  return (
    <td className="py-2 px-1 text-right align-top">
      <span className={`${negrita ? "font-semibold" : "font-medium"} ${negativa ? "text-red-700" : "text-gray-900"}`}>{soles(c.utilidad)}{c.provisional && "*"}</span>
      <span className={`block text-[11px] ${negativa ? "text-red-600" : "text-gray-500"}`}>{pct(c.pct)}</span>
    </td>
  );
}
