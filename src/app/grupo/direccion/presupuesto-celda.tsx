"use client";

/**
 * Objetivos mensuales · el presupuesto dentro de cada celda (pedido de Jahnn, 9-dic-2026).
 *   · Resumen, dentro de «Ver detalle»: presupuesto, gastado y lo que queda por gastar (fijos, variables y préstamos).
 *   · Ventana por categoría: cada una con su presupuesto (S/ o % de la venta), lo gastado, el saldo y la
 *     sugerencia. La sugerencia sale solo con datos confiables; si faltan, dice «pendiente» y no inventa cifras.
 * Es el MISMO presupuesto de «Gastos del mes»: guardar aquí cambia las mismas líneas.
 */

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Wallet, X } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import {
  getDetallePresupuestoCelda, guardarPresupuestoCelda, type CeldaPresupuesto, type DetalleCelda,
} from "@/app/actions/objetivos-presupuesto";
import { GRUPOS, NOMBRE_GRUPO, type Estado, type FilaGrupo } from "@/lib/objetivos-presupuesto";

const soles = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;

const COLOR: Record<Estado, string> = {
  // Presupuesto sin gastar no es una buena noticia ni una mala: sin color (27-dic-2026).
  ok: "text-gray-900", cerca: "text-amber-700", excedido: "text-red-700", "sin-plan": "text-gray-500", pendiente: "text-gray-500",
};

function TextoSaldo({ f }: { f: FilaGrupo }) {
  if (f.estado === "pendiente") return <span className="text-gray-500">pendiente</span>;
  if (f.estado === "sin-plan") return <span className="text-gray-500">sin presupuesto</span>;
  return <span className={COLOR[f.estado]}>{f.saldo! < 0 ? `se pasó ${soles(-f.saldo!)}` : soles(f.saldo!)}</span>;
}

/** Dentro de «Ver detalle»: los tres grupos, el total y la lista por categoría (solo para mirar; se cambia en «Editar»). */
export function ResumenPresupuestoCelda({ pres, businessId, mes }: {
  pres: CeldaPresupuesto | undefined; businessId: number; mes: string;
}) {
  const [detalle, setDetalle] = useState(false);
  if (!pres) return null;
  const t = pres.resumen.total;
  // Alerta solo si se pasó de lo presupuestado (un mes sin presupuesto no es una alerta).
  const alerta = GRUPOS.some((g) => pres.resumen[g].estado === "excedido");
  return (
    <div className="border-t border-gray-100 pt-2 text-xs text-gray-700 tabular-nums">
      <p className="flex items-center gap-1 font-semibold text-gray-900">
        <Wallet className="w-3.5 h-3.5 shrink-0" aria-hidden />Presupuesto por gastar
        {alerta && <span className="ml-auto inline-flex items-center gap-1 text-red-700"><AlertTriangle className="w-3.5 h-3.5" aria-hidden />Se pasó</span>}
      </p>
      <table className="mt-1 w-full">
        <thead><tr className="text-gray-500">
          <th className="text-left font-normal"><span className="sr-only">Grupo</span></th><th className="text-right font-normal">Presup.</th><th className="text-right font-normal">Gastado</th><th className="text-right font-normal">Por gastar</th>
        </tr></thead>
        <tbody>
          {([...GRUPOS, "total"] as const).map((g) => {
            const f = pres.resumen[g];
            return (
              <tr key={g} className={g === "total" ? "border-t border-gray-100 font-semibold text-gray-900" : ""}>
                <td className="py-0.5 pr-1">{g === "total" ? "Total" : NOMBRE_GRUPO[g].replace("Gastos ", "").replace("Pagos de ", "")}</td>
                <td className="py-0.5 text-right">{f.presupuesto !== null ? soles(f.presupuesto) : "—"}</td>
                <td className="py-0.5 pl-1 text-right">{soles(f.real)}</td>
                <td className="py-0.5 pl-1 text-right font-semibold"><TextoSaldo f={f} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {t.presupuesto !== null && <p className="mt-1 text-gray-600">Incluye impuestos y préstamos, que no entran en el EBITDA.</p>}
      {pres.aprobado && <p className="mt-1 text-gray-600">Aprobado en «Gastos del mes».</p>}
      <button type="button" onClick={() => setDetalle(true)} className="mt-2 font-medium text-[#098B5F] underline">Ver presupuesto por categoría</button>
      {detalle && <ModalPresupuestoCelda businessId={businessId} mes={mes} soloMirar onCerrar={() => setDetalle(false)} onGuardado={() => setDetalle(false)} />}
    </div>
  );
}

/** El detalle por categoría, con la sugerencia y la edición. */
export function ModalPresupuestoCelda({ businessId, mes, soloMirar = false, onCerrar, onGuardado }: { businessId: number; mes: string; soloMirar?: boolean; onCerrar: () => void; onGuardado: () => void }) {
  const { showToast } = useToast();
  const [d, setD] = useState<DetalleCelda | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Lo escrito en cada casilla (texto); solo se manda lo que cambió.
  const [valores, setValores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    getDetallePresupuestoCelda(businessId, mes).then((r) => {
      if (!vivo) return;
      if (!r.ok) { setError(r.error); return; }
      // Desde «Ver detalle» solo se mira: se cambia con el botón «Editar» de la tarjeta.
      setD(soloMirar ? { ...r.data, editable: false } : r.data);
      const v: Record<string, string> = {};
      for (const g of GRUPOS) for (const c of r.data.grupos[g]) v[c.categoria] = c.valor !== null ? String(c.valor) : "";
      setValores(v);
    });
    return () => { vivo = false; };
  }, [businessId, mes, soloMirar]);

  const original = (cat: string) => {
    for (const g of GRUPOS) { const c = d?.grupos[g].find((x) => x.categoria === cat); if (c) return c.valor !== null ? String(c.valor) : ""; }
    return "";
  };
  const num = (s: string) => Number(s.replace(/,/g, "").replace(/%/g, "").trim());
  const cambios = Object.entries(valores).filter(([cat, v]) => v.trim() !== original(cat).trim());
  const invalidos = cambios.filter(([, v]) => v.trim() !== "" && (!Number.isFinite(num(v)) || num(v) < 0));
  const sugerenciasVacias = d ? GRUPOS.flatMap((g) => d.grupos[g]).filter((c) => c.sugerido !== null && (valores[c.categoria] ?? "").trim() === "") : [];

  const guardar = async () => {
    if (!d || !cambios.length || invalidos.length) return;
    setGuardando(true);
    const r = await guardarPresupuestoCelda({
      businessId, mes, cambios: cambios.map(([categoria, v]) => ({ categoria, valor: v.trim() === "" ? null : num(v) })),
    });
    setGuardando(false);
    if (!r.ok) { showToast(r.error, "error"); return; }
    showToast(`Presupuesto de ${d.sede} · ${nombreMes(mes)} guardado. Es el mismo de «Gastos del mes».`, "success");
    onGuardado();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4" onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-label="Presupuesto del mes"
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Presupuesto · {d?.sede ?? "…"} · {nombreMes(mes)}</h2>
            <p className="text-xs text-gray-600">El mismo presupuesto de «Gastos del mes». Gastos variables en % de la venta.</p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded p-1 text-gray-500 hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {!d && !error && <div className="flex items-center gap-2 text-sm text-gray-600"><Loader2 className="w-4 h-4 animate-spin" /> Cargando…</div>}
        {d && (
          <>
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 text-sm tabular-nums">
              <Dato titulo="Meta de ventas" valor={d.meta !== null ? soles(d.meta) : "sin meta"} />
              <Dato titulo="Vendido" valor={d.ventaReal !== null ? soles(d.ventaReal) : "—"}
                pie={d.meta && d.ventaReal !== null ? `${Math.round((d.ventaReal / d.meta) * 100)}% de la meta` : undefined} />
              <Dato titulo="Presupuesto" valor={d.resumen.total.presupuesto !== null ? soles(d.resumen.total.presupuesto) : "pendiente"} />
              <Dato titulo="Presupuesto por gastar" valor={<TextoSaldo f={d.resumen.total} />} pie={`gastado ${soles(d.resumen.total.real)}`} />
            </div>
            {d.bloqueo && <p className="mb-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-700">{d.bloqueo}</p>}
            <p className="mb-2 text-xs text-gray-600">
              {d.sugerencia.confiable
                ? <>Sugerencia: promedio de {d.sugerencia.meses.join(", ")} (meses cerrados con el Excel completo).</>
                : <>{d.sugerencia.porque} No se sugiere ninguna cifra.</>}
            </p>
            {d.editable && sugerenciasVacias.length > 0 && (
              <button type="button" className="mb-3 rounded border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:border-[#098B5F] hover:text-[#098B5F]"
                onClick={() => setValores((v) => ({ ...v, ...Object.fromEntries(sugerenciasVacias.map((c) => [c.categoria, String(c.sugerido)])) }))}>
                Usar la sugerencia en las {sugerenciasVacias.length} casillas vacías
              </button>
            )}
            {GRUPOS.map((g) => (
              <div key={g} className="mb-3">
                <div className="flex items-baseline justify-between border-b border-gray-200 pb-1">
                  <h3 className="text-sm font-semibold text-gray-900">{NOMBRE_GRUPO[g]}</h3>
                  <span className="text-xs tabular-nums text-gray-600">
                    {d.resumen[g].presupuesto !== null ? soles(d.resumen[g].presupuesto!) : "—"} · gastado {soles(d.resumen[g].real)} · <b><TextoSaldo f={d.resumen[g]} /></b>
                  </span>
                </div>
                <table className="w-full text-xs tabular-nums">
                  <thead><tr className="text-gray-400">
                    <th className="py-1 text-left font-normal">Categoría</th>
                    <th className="py-1 text-right font-normal">Presupuesto</th>
                    <th className="hidden py-1 text-right font-normal sm:table-cell">En soles</th>
                    <th className="py-1 text-right font-normal">Gastado</th>
                    <th className="hidden py-1 text-right font-normal sm:table-cell">Sugerido</th>
                  </tr></thead>
                  <tbody>
                    {d.grupos[g].filter((c) => d.editable || c.valor !== null || c.real > 0).map((c) => {
                      // Se pasó: gastó más que su presupuesto, o gastó sin presupuesto en un mes que sí tiene plan.
                      const pasa = c.presupuesto !== null ? c.real > c.presupuesto + 0.5 : d.resumen.total.presupuesto !== null && c.real > 0.5;
                      return (
                        <tr key={c.categoria} className="border-t border-gray-50">
                          <td className="py-1 pr-2 text-gray-800">
                            {c.categoria}
                            {/* En el celular, «En soles» y «Sugerido» van debajo: así la tabla entra sin moverla de lado. */}
                            {c.modo === "pct" && c.presupuesto !== null && <span className="block text-gray-600 sm:hidden">= {soles(c.presupuesto)}</span>}
                            {c.sugerido !== null && <span className="block text-gray-600 sm:hidden">sugerido {c.modo === "pct" ? `${c.sugerido}%` : soles(c.sugerido)}</span>}
                          </td>
                          <td className="py-1 text-right">
                            {d.editable ? (
                              <span className="inline-flex items-center gap-1">
                                {c.modo === "soles" && <span className="text-gray-400">S/</span>}
                                <input inputMode="decimal" value={valores[c.categoria] ?? ""} placeholder="—"
                                  aria-label={`Presupuesto de ${c.categoria}`}
                                  onChange={(e) => setValores((v) => ({ ...v, [c.categoria]: e.target.value }))}
                                  className="w-20 rounded border border-gray-300 px-1 py-0.5 text-right focus:border-[#098B5F] focus:outline-none" />
                                {c.modo === "pct" && <span className="text-gray-400">%</span>}
                              </span>
                            ) : c.valor !== null ? (c.modo === "pct" ? `${c.valor}%` : soles(c.valor)) : "—"}
                          </td>
                          <td className="hidden py-1 text-right text-gray-600 sm:table-cell">{c.presupuesto !== null ? soles(c.presupuesto) : "—"}</td>
                          <td className={`py-1 text-right ${pasa ? "font-semibold text-red-700" : "text-gray-800"}`}>
                            {soles(c.real)}{pasa && <AlertTriangle className="ml-1 inline w-3 h-3" aria-label="Se pasó" />}
                          </td>
                          <td className="hidden py-1 text-right text-gray-500 sm:table-cell">
                            {c.sugerido !== null ? (c.modo === "pct" ? `${c.sugerido}%` : soles(c.sugerido)) : d.sugerencia.confiable ? "—" : "pendiente"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
            {d.editable && (
              <div className="sticky bottom-0 border-t border-gray-100 bg-white pt-3">
              {cambios.length > 0 && (
                <ul className="mb-2 max-h-28 overflow-y-auto rounded-lg bg-gray-50 px-3 py-2 text-xs tabular-nums text-gray-700" aria-label="Se va a guardar">
                  {cambios.map(([cat, v]) => {
                    const pct = GRUPOS.flatMap((g) => d.grupos[g]).find((x) => x.categoria === cat)?.modo === "pct";
                    const ver = (x: string) => (x.trim() === "" ? "sin presupuesto" : pct ? `${x.trim()}%` : `S/ ${x.trim()}`);
                    return <li key={cat}>{cat}: <span className="text-gray-500 line-through">{ver(original(cat))}</span> → <b className="text-gray-900">{ver(v)}</b></li>;
                  })}
                </ul>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {invalidos.length > 0 && <span className="mr-auto text-xs text-red-600">Revisa: {invalidos.map(([c]) => c).join(", ")}.</span>}
                <span className="text-xs text-gray-500">{cambios.length ? `${cambios.length} cambio(s) · casilla vacía = quitar` : "Sin cambios"}</span>
                <button type="button" onClick={onCerrar} disabled={guardando} className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700">Cancelar</button>
                <button type="button" onClick={() => void guardar()} disabled={!cambios.length || invalidos.length > 0 || guardando}
                  className="rounded-lg bg-[#004C40] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
                  {guardando ? "Guardando…" : "Guardar"}
                </button>
              </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Dato({ titulo, valor, pie }: { titulo: string; valor: React.ReactNode; pie?: string }) {
  return (
    <div className="rounded-lg bg-gray-50 px-3 py-2">
      <p className="text-[11px] text-gray-500">{titulo}</p>
      <p className="font-bold text-gray-900">{valor}</p>
      {pie && <p className="text-[10px] text-gray-500">{pie}</p>}
    </div>
  );
}
