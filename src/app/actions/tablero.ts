"use server";

/**
 * Lo que el tablero principal del Dashboard lee aparte de lo que la página ya trae (6-dic-2026):
 *   · las seis cifras del mes cerrado que se mira (el tablero abre en el último mes cerrado);
 *   · los pagos de un mes normal de cada sede (promedio de los 3 últimos meses cerrados + cuotas de deuda), para la liquidez;
 *   · el saldo de los fondos mutuos (reserva aparte).
 * Solo lectura; todo sale de funciones que ya existen.
 */

import { neon } from "@neondatabase/serverless";
import { requireLectura } from "@/lib/session-access";
import { getSeisCifras, type SeisCifras } from "./seis-cifras";
import { leerFinanciamientos } from "@/lib/financiamientos-sql";
import { leerPrestamosEntreSedes } from "@/lib/prestamos-entre-sedes-sql";
import { leerFondo } from "@/lib/fondos-mutuos-sql";
import { MAX_MESES_SERIE, mesesCerradosAntes, mesesEntre, promedioPagos, puntoDeSerie, type PagosMes, type PuntoSerie } from "@/lib/tablero";
import { cada100DelMes } from "@/lib/cada-100";

const sql = neon(process.env.DATABASE_URL!);
const IDS = [1, 2, 3];
const ATELIER = 1;

export type DatosTablero = {
  /** Las seis cifras del mes pedido (null si no se pudieron leer). */
  cifras: SeisCifras | null;
  /** Pagos de un mes normal por sede (0 = el grupo). */
  pagos: Record<number, PagosMes | null>;
  /** Saldo de los fondos mutuos por sede (0 = el grupo). */
  fondos: Record<number, number>;
};

export async function getTablero(mes: string): Promise<{ ok: true; data: DatosTablero } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return { ok: false, error: "Mes inválido." };
  try {
    const mesActual = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 7);
    const referencia = mesesCerradosAntes(mesActual, 3);
    const pedidos = [...new Set([mes, ...referencia])];
    const [leidos, fin, entreSedes, fondosLeidos] = await Promise.all([
      Promise.all(pedidos.map((m) => getSeisCifras(m))),
      leerFinanciamientos(sql),
      leerPrestamosEntreSedes(sql),
      Promise.all([3, 1].map(async (id) => [id, (await leerFondo(sql, id)).estimado ?? 0] as const)),
    ]);
    const porMes = new Map(pedidos.map((m, i) => [m, leidos[i].ok ? leidos[i].data : null]));

    // Cuotas de un mes: las fichas de Financiamientos con cuota conocida y, para Atelier, lo que devuelve a las otras sedes.
    // Una ficha que todavía no empieza no cuenta (la congeladora pasa de Fonavi a Atelier en marzo 2027).
    const vigente = (d: (typeof fin.deudas)[number]) => !d.saldado && (d.desde === null || d.desde.slice(0, 7) <= mesActual);
    const cuotas = (id: number) => {
      const deudas = fin.deudas.filter((d) => d.businessId === id && vigente(d)).reduce((t, d) => t + (d.cuota ?? 0), 0);
      const aSedes = id === ATELIER ? entreSedes.filter((p) => !p.saldado).reduce((t, p) => t + Math.min(p.cuota ?? 0, p.pendiente), 0) : 0;
      return deudas + aSedes;
    };
    const pagos: Record<number, PagosMes | null> = {};
    for (const id of IDS) {
      pagos[id] = promedioPagos(referencia.map((m) => ({ mes: m, partes: porMes.get(m)?.sedes.find((s) => s.businessId === id)?.caja.partes })), cuotas(id));
    }
    // El grupo: la suma de las sedes, con los préstamos entre sedes cancelados (lo que Atelier devuelve no sale del grupo).
    const deudasGrupo = fin.deudas.filter(vigente).reduce((t, d) => t + (d.cuota ?? 0), 0);
    pagos[0] = promedioPagos(referencia.map((m) => ({ mes: m, partes: porMes.get(m)?.grupo.caja.partes })), deudasGrupo);

    const fondos: Record<number, number> = { 1: 0, 2: 0, 3: 0 };
    for (const [id, saldo] of fondosLeidos) fondos[id] = saldo;
    fondos[0] = fondos[1] + fondos[2] + fondos[3];
    return { ok: true, data: { cifras: porMes.get(mes) ?? null, pagos, fondos } };
  } catch (e) {
    console.error("[getTablero] failed:", e);
    return { ok: false, error: "No se pudo armar el tablero." };
  }
}

/**
 * La evolución mes a mes de las cinco cifras del tablero (ventas, margen bruto, EBITDA, utilidad neta y flujo de caja),
 * por sede y para el grupo (clave 0). Solo meses cerrados: el mes en curso todavía no tiene cifras confiables.
 */
export async function getSerieTablero(desde: string, hasta: string): Promise<{ ok: true; meses: string[]; serie: Record<number, PuntoSerie[]> } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  const valido = /^\d{4}-(0[1-9]|1[0-2])$/;
  if (!valido.test(desde) || !valido.test(hasta)) return { ok: false, error: "Mes inválido." };
  const mesActual = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 7);
  const meses = mesesEntre(desde, hasta).filter((m) => m < mesActual);
  if (meses.length === 0) return { ok: false, error: "Elige meses ya cerrados." };
  if (meses.length > MAX_MESES_SERIE) return { ok: false, error: `Elige hasta ${MAX_MESES_SERIE} meses.` };
  try {
    const leidos = await Promise.all(meses.map((m) => getSeisCifras(m)));
    const serie: Record<number, PuntoSerie[]> = { 0: [], 1: [], 2: [], 3: [] };
    meses.forEach((mes, i) => {
      const r = leidos[i];
      if (!r.ok) {
        for (const k of [0, ...IDS]) serie[k].push(puntoDeSerie(mes, null, null, null, null));
        return;
      }
      const c = r.data;
      const cada = cada100DelMes(c);
      for (const id of IDS) {
        const s = c.sedes.find((x) => x.businessId === id);
        serie[id].push(puntoDeSerie(mes, cada.sedes[id], s?.ganancia, s?.gananciaPct, s?.caja.partes));
      }
      serie[0].push(puntoDeSerie(mes, cada.grupo, c.grupo.ganancia, c.grupo.gananciaPct, c.grupo.caja.partes));
    });
    return { ok: true, meses, serie };
  } catch (e) {
    console.error("[getSerieTablero] failed:", e);
    return { ok: false, error: "No se pudo leer la evolución." };
  }
}
