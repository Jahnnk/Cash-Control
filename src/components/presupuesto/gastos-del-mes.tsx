"use client";

/**
 * Gastos del mes (pedido de Jahnn, 8-dic-2026): una sola pantalla, simple y visual, con los gastos de cada sede por mes
 * en tres bloques —variables, fijos y préstamos— y cada categoría contra su presupuesto. Reemplaza la vista del
 * Presupuesto; el detalle por área y el editor para armar/aprobar quedan plegados debajo (presupuesto-vista.tsx).
 *
 * Datos: los mismos de siempre (actions/presupuesto.ts + actions/financiamientos.ts). Orden en bloques: lib/gastos-del-mes.ts.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Landmark, Repeat, ShoppingBasket, Store, TrendingUp } from "lucide-react";
import { getPresupuesto } from "@/app/actions/presupuesto";
import { getFinanciamientos } from "@/app/actions/financiamientos";
import { armarEmpresa, armarSede, type FilaCategoria, type Semaforo } from "@/lib/presupuesto";
import { bloquesDeGasto, deudasDelMes, pagosSinFicha, type TotalBloque } from "@/lib/gastos-del-mes";
import { nombreMes as mesLargo } from "@/lib/financiamientos";

const SEDES = [{ id: 3, nombre: "Centro" }, { id: 2, nombre: "Fonavi" }, { id: 1, nombre: "Atelier" }];
const soles = (n: number) => `S/ ${Math.round(n).toLocaleString("es-PE")}`;
const pct = (n: number) => `${n.toLocaleString("es-PE", { maximumFractionDigits: 1 })}%`;
const mesMas = (mes: string, n: number) => {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const nombreCategoria = (c: string) => c.charAt(0) + c.slice(1).toLowerCase();

const COLOR: Record<Semaforo, { barra: string; texto: string }> = {
  verde: { barra: "bg-emerald-500", texto: "text-emerald-700" },
  ambar: { barra: "bg-amber-400", texto: "text-amber-700" },
  rojo: { barra: "bg-red-500", texto: "text-red-700" },
  "sin-plan": { barra: "bg-amber-400", texto: "text-amber-700" },
  neutro: { barra: "bg-gray-300", texto: "text-gray-500" },
};

/** Barra de lo gastado contra el presupuesto. La raya marca el 100%. */
function Barra({ real, presupuestado, semaforo }: { real: number; presupuestado: number | null; semaforo: Semaforo }) {
  const usado = presupuestado && presupuestado > 0 ? (real / presupuestado) * 100 : real > 0 ? 125 : 0;
  return (
    <div className="relative h-2 w-full rounded-full bg-gray-100 overflow-hidden" aria-hidden>
      <div className={`absolute inset-y-0 left-0 rounded-full ${COLOR[semaforo].barra}`} style={{ width: `${Math.min(usado, 125) / 1.25}%` }} />
      <div className="absolute inset-y-0 w-px bg-gray-500" style={{ left: "80%" }} />
    </div>
  );
}

function FilaCat({ c, venta }: { c: FilaCategoria; venta: number | null }) {
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-gray-800">{nombreCategoria(c.categoria)}</span>
        <span className="tabular-nums text-gray-900 whitespace-nowrap">
          <b>{soles(c.real)}</b>
          <span className="text-gray-500"> {c.presupuestado !== null ? `de ${soles(c.presupuestado)}` : "· sin presupuesto"}</span>
        </span>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <Barra real={c.real} presupuestado={c.presupuestado} semaforo={c.semaforo} />
        <span className={`w-28 shrink-0 text-right text-[11px] tabular-nums ${COLOR[c.semaforo].texto}`}>
          {c.real === 0 && c.modo === "pct" && c.valor !== null ? `plan: ${pct(c.valor)} de la venta`
            : venta && venta > 0 ? `${pct((c.real / venta) * 100)} de la venta` : c.ejecucion !== null ? pct(c.ejecucion) : ""}
        </span>
      </div>
    </li>
  );
}

function Bloque({ titulo, ayuda, icono: Icono, total, children }: { titulo: string; ayuda: string; icono: typeof Store; total: TotalBloque; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-emerald-50 p-1.5 text-[#004C40]"><Icono className="h-4 w-4" /></span>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{titulo}</h3>
            <p className="text-[11px] text-gray-500">{ayuda}</p>
          </div>
        </div>
        <div className="shrink-0 whitespace-nowrap text-right">
          <p className="text-base font-bold tabular-nums text-gray-900">{soles(total.real)}</p>
          <p className="text-[11px] tabular-nums text-gray-500">{total.presupuestado !== null ? `de ${soles(total.presupuestado)}` : "sin presupuesto"}</p>
        </div>
      </header>
      <div className="mt-2"><Barra real={total.real} presupuestado={total.presupuestado} semaforo={total.semaforo} /></div>
      {children}
    </section>
  );
}

function Tarjeta({ titulo, valor, pie }: { titulo: string; valor: string; pie: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4">
      <p className="text-xs font-medium text-gray-600">{titulo}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-gray-900">{valor}</p>
      <p className="mt-0.5 text-[11px] text-gray-500">{pie}</p>
    </div>
  );
}

export function GastosDelMes({ sedeFija = null }: { sedeFija?: number | null }) {
  const mesActual = useMemo(() => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 7), []);
  const [mes, setMes] = useState(mesActual);
  const [sede, setSede] = useState<number | null>(sedeFija);
  const [pres, setPres] = useState<Awaited<ReturnType<typeof getPresupuesto>> | null>(null);
  const [fin, setFin] = useState<Awaited<ReturnType<typeof getFinanciamientos>> | null>(null);

  const cargar = useCallback(async () => setPres(await getPresupuesto(mes, sedeFija)), [mes, sedeFija]);
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- fetch al cambiar de mes */
    cargar();
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [cargar]);
  useEffect(() => { getFinanciamientos().then(setFin); }, []);

  const vista = useMemo(() => {
    if (!pres?.ok) return null;
    const d = pres.data;
    const ctx = { enCurso: d.enCurso, avanceMes: d.avanceMes };
    const sedes = d.sedes.map((s) => armarSede({
      businessId: s.businessId, sede: s.sede, lineas: s.lineas, ventaEsperada: s.cabecera?.ventaEsperada ?? null, ventaReal: s.ventaReal, real: s.real,
    }, ctx));
    const elegida = sede !== null ? sedes.find((s) => s.businessId === sede) ?? null : null;
    const areas = elegida ? elegida.areas : armarEmpresa(sedes, ctx).areas;
    const datosSedes = d.sedes.filter((s) => sede === null || s.businessId === sede);
    const ventaReal = datosSedes.reduce((t, s) => t + (s.ventaReal ?? 0), 0);
    const ventaEsperada = datosSedes.reduce((t, s) => t + (s.cabecera?.ventaEsperada ?? 0), 0);
    const aprobadas = datosSedes.filter((s) => s.cabecera?.aprobadoEl).length;
    const conPlan = datosSedes.filter((s) => s.lineas.length > 0).length;
    return { d, bloques: bloquesDeGasto(areas), ventaReal, ventaEsperada, aprobadas, conPlan, n: datosSedes.length };
  }, [pres, sede]);

  const ids = sede !== null ? [sede] : SEDES.map((s) => s.id);
  const deudas = fin?.ok ? deudasDelMes(fin.deudas, mes, ids) : [];
  const sinFicha = fin?.ok ? pagosSinFicha(fin.sinDeuda, mes, ids) : 0;
  // Lo que salió como préstamo y no es de ninguna ficha ni pago suelto: las cuotas de los préstamos entre sedes.
  const entreSedes = vista ? Math.max(0, vista.bloques.totales.prestamos.real - deudas.reduce((t, d) => t + d.pagado, 0) - sinFicha) : 0;
  const venta = vista ? (vista.ventaReal > 0 ? vista.ventaReal : vista.ventaEsperada) : null;

  return (
    <div className="space-y-4 max-w-6xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Gastos del mes</h1>
          <p className="text-sm text-gray-600 mt-1">Lo que salió en cada categoría contra su presupuesto, y los préstamos que se pagan.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sedeFija === null && (
            <div className="inline-flex rounded-xl bg-gray-100 p-1 gap-1" role="radiogroup" aria-label="Sede">
              {[{ id: null, nombre: "Grupo" }, ...SEDES].map((s) => (
                <button key={s.nombre} type="button" role="radio" aria-checked={sede === s.id} onClick={() => setSede(s.id)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium ${sede === s.id ? "bg-[#004C40] text-white" : "text-gray-700 hover:bg-white"}`}>
                  {s.nombre}
                </button>
              ))}
            </div>
          )}
          <div className="inline-flex items-center gap-1 rounded-xl bg-gray-100 p-1">
            <button type="button" onClick={() => { setPres(null); setMes(mesMas(mes, -1)); }} className="p-1.5 rounded-lg hover:bg-white" aria-label="Mes anterior"><ChevronLeft className="w-4 h-4" /></button>
            <span className="px-2 text-sm font-medium text-gray-900 min-w-32 text-center capitalize">{mesLargo(mes)}</span>
            <button type="button" onClick={() => { setPres(null); setMes(mesMas(mes, 1)); }} disabled={mes >= mesMas(mesActual, 3)} className="p-1.5 rounded-lg hover:bg-white disabled:opacity-30" aria-label="Mes siguiente"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      </header>

      {!pres ? (
        <div className="flex items-center gap-2 text-sm text-gray-500 py-10"><Loader2 className="w-4 h-4 animate-spin" /> Cargando los gastos…</div>
      ) : !pres.ok ? (
        <p className="text-sm text-red-700 py-10">{pres.error}</p>
      ) : vista && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Tarjeta titulo={vista.ventaReal > 0 ? "Venta del mes" : "Venta esperada"} valor={venta ? soles(venta) : "—"}
              pie={vista.ventaReal > 0 && vista.ventaEsperada > 0 ? `meta ${soles(vista.ventaEsperada)}` : vista.ventaReal > 0 ? "sin meta" : "todavía sin ventas"} />
            <Tarjeta titulo="Variables" valor={soles(vista.bloques.totales.variables.real)}
              pie={vista.bloques.totales.variables.presupuestado !== null ? `de ${soles(vista.bloques.totales.variables.presupuestado)}${venta ? ` · ${pct((vista.bloques.totales.variables.real / venta) * 100)} de la venta` : ""}` : "sin presupuesto"} />
            <Tarjeta titulo="Fijos" valor={soles(vista.bloques.totales.fijos.real)}
              pie={vista.bloques.totales.fijos.presupuestado !== null ? `de ${soles(vista.bloques.totales.fijos.presupuestado)}` : "sin presupuesto"} />
            <Tarjeta titulo="Préstamos" valor={soles(vista.bloques.totales.prestamos.real)}
              pie={vista.bloques.totales.prestamos.presupuestado !== null ? `de ${soles(vista.bloques.totales.prestamos.presupuestado)}` : "sin presupuesto"} />
          </div>

          <p className="text-xs text-gray-500">
            {vista.conPlan === 0 ? "Este mes no tiene presupuesto." : vista.aprobadas === vista.n ? "Presupuesto aprobado." : `Presupuesto en borrador: ${vista.aprobadas} de ${vista.n} ${vista.n === 1 ? "sede aprobada" : "sedes aprobadas"}. Se aprueba en «Armar el presupuesto», más abajo.`}
            {vista.d.enCurso && ` Van ${pct(vista.d.avanceMes)} del mes.`}
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <Bloque titulo="Variables" ayuda="Suben con la venta: insumos, empaques, delivery…" icono={ShoppingBasket} total={vista.bloques.totales.variables}>
              <ul className="mt-2 divide-y divide-gray-100">{vista.bloques.variables.map((c) => <FilaCat key={c.categoria} c={c} venta={venta} />)}</ul>
            </Bloque>
            <Bloque titulo="Fijos" ayuda="Se pagan vendas más o menos: planilla, alquiler…" icono={Store} total={vista.bloques.totales.fijos}>
              <ul className="mt-2 divide-y divide-gray-100">{vista.bloques.fijos.map((c) => <FilaCat key={c.categoria} c={c} venta={null} />)}</ul>
            </Bloque>
            <Bloque titulo="Préstamos y obligaciones" ayuda="Cuotas de préstamos y tarjetas" icono={Landmark} total={vista.bloques.totales.prestamos}>
              {!fin ? (
                <p className="mt-3 text-xs text-gray-500">Cargando los préstamos…</p>
              ) : deudas.length === 0 && sinFicha === 0 && entreSedes < 1 ? (
                <p className="mt-3 text-xs text-gray-500">No hay cuotas este mes.</p>
              ) : (
                <ul className="mt-2 divide-y divide-gray-100">
                  {deudas.map((d) => (
                    <li key={d.id} className="py-2 text-sm">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-gray-800">{d.nombre}{sede === null && <span className="text-gray-500"> · {d.sede}</span>}</span>
                        <span className="tabular-nums whitespace-nowrap">
                          <b className={d.pagado > 0 ? "text-emerald-700" : "text-gray-900"}>{d.pagado > 0 ? `Pagado ${soles(d.pagado)}` : "Por pagar"}</b>
                          <span className="text-gray-500"> · cuota {d.cuota !== null ? soles(d.cuota) : "—"}</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500">
                        {d.saldo !== null ? `Falta ${soles(d.saldo)}` : "Falta dato del saldo"}{d.terminaEn ? ` · termina en ${mesLargo(d.terminaEn)}` : ""}
                      </p>
                    </li>
                  ))}
                  {entreSedes >= 1 && (
                    <li className="py-2 text-sm">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-gray-800">Préstamos entre sedes</span>
                        <b className="tabular-nums text-emerald-700">Pagado {soles(entreSedes)}</b>
                      </div>
                      <p className="text-[11px] text-gray-500">Cuotas que una sede le devuelve a otra.</p>
                    </li>
                  )}
                  {sinFicha > 0 && (
                    <li className="py-2 text-sm">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-amber-700">Pagos sin ficha</span>
                        <b className="tabular-nums text-gray-900">{soles(sinFicha)}</b>
                      </div>
                      <p className="text-[11px] text-gray-500">Préstamos que se pagan pero no están registrados.</p>
                    </li>
                  )}
                </ul>
              )}
            </Bloque>
          </div>

          {(vista.bloques.inversion > 0 || vista.bloques.ahorro > 0) && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
              <span className="font-medium text-gray-700">Fuera de los gastos:</span>
              {vista.bloques.inversion > 0 && <span className="inline-flex items-center gap-1"><TrendingUp className="h-3.5 w-3.5" /> Inversión {soles(vista.bloques.inversion)}</span>}
              {vista.bloques.ahorro > 0 && <span className="inline-flex items-center gap-1"><Repeat className="h-3.5 w-3.5" /> Ahorro y socios {soles(vista.bloques.ahorro)}</span>}
            </p>
          )}
        </>
      )}
    </div>
  );
}
