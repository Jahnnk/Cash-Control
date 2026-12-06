"use client";

/**
 * El tablero principal del Dashboard de Grupo (pedido de Jahnn, 6-dic-2026): ventas por sede, margen bruto, EBITDA en S/ y %,
 * y la caja ordenada en tres partes más la liquidez de hoy. Abre en el último mes cerrado (cifras confiables); el mes en curso
 * se puede elegir y dice «estimado». Cálculo: lib/tablero.ts (margen y EBITDA = las líneas de «De cada S/ 100»).
 */

import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { getTablero, type DatosTablero } from "@/app/actions/tablero";
import type { SeisCifras } from "@/app/actions/seis-cifras";
import { cada100DelMes, type Cada100Mes, type Tono } from "@/lib/cada-100";
import { cajaDe, liquidezDe, resultadoDe, SEMANAS_BIEN, SEMANAS_OJO, type CajaTablero, type LiquidezTablero, type ResultadoTablero } from "@/lib/tablero";
import type { LiquidezGrupo } from "@/lib/liquidez";
import { mesesEntre, PRIMER_MES_TABLERO } from "@/lib/tablero";
import { EvolucionTablero } from "./evolucion-tablero";
import { EBITDA_EFICIENTE_PCT, EBITDA_FRAGIL_PCT } from "@/lib/regla-33";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (mes: string) => { const n = MESES[Number(mes.slice(5, 7)) - 1]; return n.charAt(0).toUpperCase() + n.slice(1); };
const mesAnterior = (mes: string) => { const [y, m] = mes.split("-").map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); };

const soles = (n: number) => `S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
const conSigno = (n: number) => `${n < 0 ? "−" : n > 0 ? "+" : ""}${soles(n)}`;
const pct = (n: number | null) => (n === null ? "—" : `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("es-PE", { maximumFractionDigits: 1 })}%`);
const TEXTO: Record<Tono, string> = { bien: "text-emerald-700", ojo: "text-amber-700", mal: "text-red-700", neutro: "text-gray-900" };
const tonoCaja = (n: number | null): Tono => (n === null ? "neutro" : n < 0 ? "mal" : "bien");
/** La utilidad no lleva semáforo propio (el del EBITDA ya juzga el mes): solo rojo si es pérdida. */
const tonoUtilidad = (n: number | null): Tono => (n !== null && n < 0 ? "mal" : "neutro");

const SEDES = [{ id: 2, nombre: "Fonavi" }, { id: 3, nombre: "Centro" }, { id: 1, nombre: "Atelier" }];

/** Utilidad neta = la «Ganancia real» de las seis cifras (ventas − costos − gastos − impuestos). En el mes abierto no se muestra. */
type Utilidad = { monto: number | null; pct: number | null; porque: string | null };
type Fila = { id: number | null; nombre: string; r: ResultadoTablero; u: Utilidad; caja: CajaTablero | null; liq: LiquidezTablero };

type Props = {
  mesActual: string;
  /** El mes que se mira en el Dashboard. */
  mes: string;
  enCurso: boolean;
  /** Las cifras y el EBITDA del mes del Dashboard (en el mes en curso, estimado). */
  cifras: SeisCifras | null;
  cada: Cada100Mes | null;
  liquidez: LiquidezGrupo | null;
  /** null = el grupo. */
  sede: number | null;
  onSede: (id: number | null) => void;
};

export function TableroPrincipal({ mesActual, mes, enCurso, cifras, cada, liquidez, sede, onSede }: Props) {
  // En el mes en curso, el tablero abre en el último mes cerrado: el Excel llega atrasado y a mitad de mes las cifras engañan.
  // Cualquier otro mes se elige en el mismo tablero (pedido de Jahnn, 6-dic-2026).
  const ultimoCerrado = mesAnterior(mesActual);
  const [mesVisto, setMesVisto] = useState(enCurso ? ultimoCerrado : mes);
  const mostrarCurso = enCurso && mesVisto === mesActual;
  // Las cifras de la página sirven si son del mes que se mira (el en curso, o el mes pasado elegido en el Dashboard).
  const dePagina = mostrarCurso || (!enCurso && mesVisto === mes);
  // Siempre se pide un mes cerrado: trae los pagos de 30 días (liquidez) y, si hace falta, sus cifras.
  const mesPedido = mostrarCurso ? ultimoCerrado : mesVisto;
  const [leido, setLeido] = useState<{ mes: string; datos: DatosTablero | null } | null>(null);
  useEffect(() => {
    let vivo = true;
    getTablero(mesPedido).then((r) => { if (vivo) setLeido({ mes: mesPedido, datos: r.ok ? r.data : null }); });
    return () => { vivo = false; };
  }, [mesPedido]);
  const datos: DatosTablero | null | undefined = leido === null ? undefined : leido.datos;
  const alDia = leido?.mes === mesPedido;

  const base = useMemo((): { cifras: SeisCifras; cada: Cada100Mes } | null => {
    if (dePagina) return cifras && cada ? { cifras, cada } : null;
    const c = alDia ? datos?.cifras : null;
    return c ? { cifras: c, cada: cada100DelMes(c) } : null;
  }, [dePagina, cifras, cada, datos, alDia]);

  const filas: Fila[] = useMemo(() => {
    if (!base) return [];
    const saldoDe = (id: number | null) => (liquidez ? (id === null ? liquidez.total : liquidez.sedes.find((s) => s.businessId === id)?.total ?? null) : null);
    const pagosDe = (id: number | null) => datos?.pagos[id ?? 0] ?? null;
    const fondosDe = (id: number | null) => datos?.fondos[id ?? 0] ?? 0;
    // La utilidad se aparta y se juzga con el mes cerrado: a mitad de mes la planilla y el alquiler aún no se pagan.
    const utilidad = (ganancia: number | null | undefined, pctG: number | null | undefined, porque: string | null): Utilidad => mostrarCurso
      ? { monto: null, pct: null, porque: "se ve al cerrar el mes" }
      : ganancia == null ? { monto: null, pct: null, porque: porque ?? "sin datos" } : { monto: ganancia, pct: pctG ?? null, porque: null };
    const deSede = SEDES.map(({ id, nombre }): Fila => {
      const c = base.cifras.sedes.find((s) => s.businessId === id);
      return { id, nombre, r: resultadoDe(base.cada.sedes[id]), u: utilidad(c?.ganancia, c?.gananciaPct, c?.sinResultadoPorque ?? null), caja: cajaDe(c?.caja.partes), liq: liquidezDe(saldoDe(id), pagosDe(id), fondosDe(id)) };
    });
    return [...deSede, { id: null, nombre: "Grupo", r: resultadoDe(base.cada.grupo), u: utilidad(base.cifras.grupo.ganancia, base.cifras.grupo.gananciaPct, base.cifras.grupo.sinResultado.length ? "falta alguna sede" : null), caja: cajaDe(base.cifras.grupo.caja.partes), liq: liquidezDe(saldoDe(null), pagosDe(null), fondosDe(null)) }];
  }, [base, datos, liquidez, mostrarCurso]);

  const elegida = filas.find((f) => f.id === sede) ?? filas.find((f) => f.id === null);
  const cargando = !dePagina && !alDia;
  const opciones = [...(enCurso ? [mesActual] : []), ...mesesEntre(PRIMER_MES_TABLERO, ultimoCerrado).reverse()];
  const provisional = filas.some((f) => f.r.provisional);
  const estimado = filas.some((f) => f.r.estimado);

  return (
    <section aria-labelledby="tablero-titulo" className="min-w-0 rounded-3xl border border-gray-200/80 bg-white p-5 sm:p-7">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="tablero-titulo" className="text-lg font-semibold tracking-tight text-gray-900 sm:text-xl">
            {mostrarCurso ? `Cómo va ${nombreMes(mesVisto)}` : `Cómo nos fue en ${nombreMes(mesVisto)} ${mesVisto.slice(0, 4)}`}{elegida && elegida.id !== null ? ` · ${elegida.nombre}` : ""}
          </h2>
          <p className="mt-0.5 text-sm text-gray-500">
            {mostrarCurso ? "Estimado al cierre: el Excel del mes todavía no está completo." : "Mes cerrado: ventas de Byte y gastos del Excel."}
            {provisional && !mostrarCurso ? " El Excel no llega a fin de mes: las cifras pueden cambiar." : ""}
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-500">
          <span>Mes</span>
          <select value={mesVisto} onChange={(e) => setMesVisto(e.target.value)} aria-label="Qué mes mirar"
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-900">
            {opciones.map((m) => (
              <option key={m} value={m}>{nombreMes(m)} {m.slice(0, 4)}{m === mesActual ? " · estimado" : m === ultimoCerrado ? " · último cerrado" : ""}</option>
            ))}
          </select>
        </label>
      </header>

      {cargando ? <p className="mt-4 text-sm text-gray-500">Cargando las cifras de {nombreMes(mesVisto)}…</p>
        : !elegida ? <p className="mt-4 text-sm text-gray-500">No se pudieron calcular las cifras de {nombreMes(mesVisto)}.</p>
        : (
          <>
            <Fichas f={elegida} estimado={estimado} />
            <TablaSedes filas={filas} sede={sede} onSede={onSede} />
            <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
              <FlujoTresPartes f={elegida} mesNombre={nombreMes(mesVisto)} grupo={elegida.id === null} />
              <LiquidezHoy l={elegida.liq} pagos={datos?.pagos[elegida.id ?? 0] ?? null} cargando={datos === undefined} />
            </div>
            <EvolucionTablero sede={sede} nombre={elegida.nombre} hastaInicial={mostrarCurso ? ultimoCerrado : mesVisto} ultimoCerrado={ultimoCerrado}
              onMes={(m) => { setMesVisto(m); document.getElementById("tablero-titulo")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} />
          </>
        )}
    </section>
  );
}

function Ficha({ titulo, cifra, tono = "neutro", nota, concepto }: { titulo: string; cifra: string; tono?: Tono; nota: string; concepto?: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-gray-50 p-3 sm:p-4">
      <div className="text-xs font-medium text-gray-500">{titulo}</div>
      <div className={`mt-1 truncate text-xl font-semibold tabular-nums tracking-tight sm:text-2xl ${TEXTO[tono]}`}>{cifra}</div>
      <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-gray-500">{nota}</div>
      {/* El concepto, sutil y al pie, para que las cifras de todas las fichas queden a la misma altura. */}
      {concepto && <div className="mt-1.5 border-t border-gray-200/70 pt-1.5 text-[11px] italic leading-snug text-gray-400">{concepto}</div>}
    </div>
  );
}

function Fichas({ f, estimado }: { f: Fila; estimado: boolean }) {
  const { r, caja, liq } = f;
  const est = estimado ? " · estimado" : "";
  return (
    <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
      <Ficha titulo="1. Ventas" cifra={r.ventas !== null ? soles(r.ventas) : "—"}
        nota={f.id === null ? `3 sedes, sin ventas internas${estimado ? " · al ritmo actual" : ""}` : `vendido${estimado ? " · al ritmo actual" : ""}`} />
      <Ficha titulo="2. Margen bruto" cifra={pct(r.margenPct)} concepto="De cada S/ 100 vendidos, lo que queda tras pagar lo que cuesta hacer el producto"
        nota={r.margenBruto !== null ? `${soles(r.margenBruto)} en el mes${est}` : r.porque ?? "sin datos"} />
      <Ficha titulo="3. EBITDA" cifra={r.ebitda !== null ? `${r.ebitda < 0 ? "−" : ""}${soles(r.ebitda)}` : "—"} tono={r.ebitdaTono}
        nota={r.ebitdaPct !== null ? `${pct(r.ebitdaPct)} de la venta · meta ${pct(r.ebitdaMeta)}${est}` : r.porque ?? "sin datos"} />
      <Ficha titulo="4. Utilidad neta" cifra={f.u.monto !== null ? `${f.u.monto < 0 ? "−" : ""}${soles(f.u.monto)}` : "—"} tono={tonoUtilidad(f.u.monto)}
        nota={f.u.monto !== null ? `${pct(f.u.pct)} de la venta · después de impuestos` : f.u.porque ?? "sin datos"} />
      <Ficha titulo="5. Flujo de caja" cifra={caja ? conSigno(caja.operacion) : "—"} tono={tonoCaja(caja?.operacion ?? null)}
        nota={caja ? `de la operación${liq.semanas !== null ? ` · hoy cubre ${liq.semanas.toLocaleString("es-PE")} sem. de pagos` : ""}` : "falta el Excel"} />
    </div>
  );
}

function TablaSedes({ filas, sede, onSede }: { filas: Fila[]; sede: number | null; onSede: (id: number | null) => void }) {
  const th = "px-3 py-2 text-right font-medium";
  const td = "px-3 py-2.5 text-right tabular-nums";
  return (
    <div className="mt-4 overflow-x-auto rounded-2xl border border-gray-200">
      <table className="w-full min-w-[820px] text-sm">
        <thead className="bg-gray-50 text-xs text-gray-500">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Sede</th>
            <th className={th}>Ventas</th><th className={th}>Margen bruto</th><th className={th}>EBITDA</th><th className={th}>EBITDA %</th>
            <th className={th}>Utilidad neta</th><th className={th}>Utilidad %</th><th className={th}>Flujo de caja</th><th className={th}>Liquidez</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            const activa = f.id === sede;
            const grupo = f.id === null;
            return (
              <tr key={f.nombre} onClick={() => onSede(grupo || activa ? null : f.id)}
                className={`cursor-pointer border-t ${grupo ? "border-gray-300 font-semibold" : "border-gray-100"} ${activa ? "bg-emerald-50/60" : "hover:bg-gray-50"}`}>
                <td className="px-3 py-2.5 text-left">
                  <button type="button" className="text-left text-gray-900 hover:underline" aria-pressed={activa}>{f.nombre}</button>
                </td>
                <td className={td}>{f.r.ventas !== null ? Math.round(f.r.ventas).toLocaleString("es-PE") : "—"}</td>
                <td className={td}>{pct(f.r.margenPct)}</td>
                <td className={`${td} ${TEXTO[f.r.ebitdaTono]}`}>{f.r.ebitda !== null ? `${f.r.ebitda < 0 ? "−" : ""}${Math.round(Math.abs(f.r.ebitda)).toLocaleString("es-PE")}` : "—"}</td>
                <td className={`${td} ${TEXTO[f.r.ebitdaTono]}`}>{pct(f.r.ebitdaPct)}</td>
                <td className={`${td} ${TEXTO[tonoUtilidad(f.u.monto)]}`}>{f.u.monto !== null ? `${f.u.monto < 0 ? "−" : ""}${Math.round(Math.abs(f.u.monto)).toLocaleString("es-PE")}` : "—"}</td>
                <td className={`${td} ${TEXTO[tonoUtilidad(f.u.monto)]}`}>{pct(f.u.pct)}</td>
                <td className={`${td} ${TEXTO[tonoCaja(f.caja?.operacion ?? null)]}`}>{f.caja ? `${f.caja.operacion < 0 ? "−" : "+"}${Math.round(Math.abs(f.caja.operacion)).toLocaleString("es-PE")}` : "—"}</td>
                <td className={`${td} ${TEXTO[f.liq.tono]}`}>{f.liq.semanas !== null ? `${f.liq.semanas.toLocaleString("es-PE")} sem.` : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-gray-100 px-3 py-2 text-[11px] text-gray-500">
        Toca una sede para ver solo esa. Utilidad neta = ventas − costos − gastos − impuestos. Flujo de caja = lo que dejó la operación (cobros − pagos), sin préstamos, ahorro ni equipos. Grupo: lo que Atelier le vende a las cafeterías se cuenta una sola vez. EBITDA: verde desde {EBITDA_EFICIENTE_PCT}%, ámbar desde {EBITDA_FRAGIL_PCT}%, rojo debajo.
      </p>
    </div>
  );
}

function Linea({ texto, nota, monto, fuerte = false }: { texto: string; nota?: string; monto: number; fuerte?: boolean }) {
  return (
    <li className={`flex items-baseline justify-between gap-3 ${fuerte ? "border-t border-gray-200 pt-2" : ""}`}>
      <span className={fuerte ? "font-medium text-gray-900" : "text-gray-700"}>{texto}{nota && <span className="block text-[11px] text-gray-500">{nota}</span>}</span>
      <b className={`whitespace-nowrap tabular-nums ${fuerte ? TEXTO[tonoCaja(monto)] : "text-gray-900"}`}>{conSigno(monto)}</b>
    </li>
  );
}

function FlujoTresPartes({ f, mesNombre, grupo }: { f: Fila; mesNombre: string; grupo: boolean }) {
  const c = f.caja;
  return (
    <div className="rounded-2xl bg-gray-50 p-4">
      <h3 className="text-sm font-semibold text-gray-900">Flujo de caja de {mesNombre}</h3>
      {!c ? <p className="mt-2 text-sm text-gray-500">Falta el Excel de este mes.</p> : (
        <>
          <ul className="mt-3 space-y-2 text-sm">
            <Linea texto="A · La operación" nota="cobros − pagos del negocio: ¿genera dinero?" monto={c.operacion} />
            <Linea texto="B · Deudas y préstamos" nota={grupo ? "bancos y familia · los de entre sedes se cancelan" : "bancos, familia y entre sedes"} monto={c.financiamiento} />
            <Linea texto="C · Ahorro, equipos y socios" nota="fondos mutuos, equipos, obras, utilidades" monto={c.ahorroInversion} />
            <Linea texto="Cambio en banco y caja" monto={c.cambio} fuerte />
          </ul>
          {c.operacion < 0 && c.cambio >= 0 && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-snug text-amber-800">
              La caja subió por un préstamo o un rescate, no por la operación: el negocio pagó más de lo que cobró.
            </p>
          )}
          {c.operacion >= 0 && c.cambio < 0 && (
            <p className="mt-2 rounded-lg bg-sky-50 px-3 py-2 text-xs leading-snug text-sky-800">
              La operación dejó dinero; la caja bajó por cuotas, ahorro, equipos o utilidades.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function LiquidezHoy({ l, pagos, cargando }: { l: LiquidezTablero; pagos: DatosTablero["pagos"][number]; cargando: boolean }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <div className="rounded-2xl bg-gray-50 p-4">
      <h3 className="text-sm font-semibold text-gray-900">Liquidez hoy · ¿alcanza para pagar?</h3>
      {cargando ? <p className="mt-2 text-sm text-gray-500">Calculando…</p> : l.saldo === null ? <p className="mt-2 text-sm text-gray-500">No se conoce el saldo de hoy.</p> : (
        <>
          <ul className="mt-3 space-y-2 text-sm">
            <li className="flex items-baseline justify-between gap-3"><span className="text-gray-700">Banco y caja</span><b className="whitespace-nowrap tabular-nums text-gray-900">{soles(l.saldo)}</b></li>
            {l.pagos !== null && (
              <li className="flex items-baseline justify-between gap-3">
                <span className="text-gray-700">Pagos de los próximos 30 días<span className="block text-[11px] text-gray-500">sin contar lo que se venda</span></span>
                <b className="whitespace-nowrap tabular-nums text-gray-900">−{soles(l.pagos)}</b>
              </li>
            )}
            {l.sobra !== null && (
              <li className="flex items-baseline justify-between gap-3 border-t border-gray-200 pt-2">
                <span className="font-medium text-gray-900">{l.sobra >= 0 ? "Sobra" : "Falta"}{l.semanas !== null && <span className={`block text-[11px] font-normal ${TEXTO[l.tono]}`}>cubre {l.semanas.toLocaleString("es-PE")} semanas de pagos</span>}</span>
                <b className={`whitespace-nowrap tabular-nums ${TEXTO[l.sobra >= 0 ? "bien" : "mal"]}`}>{conSigno(l.sobra)}</b>
              </li>
            )}
          </ul>
          {l.fondos > 0.5 && <p className="mt-2 text-[11px] text-gray-500">Fondos mutuos aparte: {soles(l.fondos)} (reserva, no se cuenta).</p>}
          {pagos && (
            <>
              <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                {abierto ? "Cerrar" : "Cómo se calcula"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${abierto ? "rotate-180" : ""}`} aria-hidden />
              </button>
              {abierto && (
                <ul className="mt-1.5 space-y-1 text-xs text-gray-600">
                  <li className="flex justify-between gap-3"><span>Lo que paga la operación en un mes (promedio de {pagos.meses.map(nombreMes).join(", ")})</span><b className="tabular-nums">{soles(pagos.operacion)}</b></li>
                  <li className="flex justify-between gap-3"><span>Cuotas de deuda de un mes (Financiamientos y préstamos entre sedes)</span><b className="tabular-nums">{soles(pagos.cuotas)}</b></li>
                  <li className="pt-1 text-[11px] text-gray-500">Verde: cubre {SEMANAS_BIEN} semanas o más · ámbar: {SEMANAS_OJO} a {SEMANAS_BIEN} · rojo: menos de {SEMANAS_OJO}.</li>
                </ul>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
