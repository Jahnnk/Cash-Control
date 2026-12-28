"use server";

/**
 * Sistema de Dirección → Metas (6-dic-2026). Pedido de Jahnn: ver las metas del trimestre y cómo avanza cada sede
 * día a día; y, simple, cuánta utilidad neta deja cada sede mes a mes. Solo lectura.
 *   · Ventas: la meta de lib/metas-ventas-sql.ts contra la venta oficial (Byte conciliada, la misma del bono).
 *   · Utilidad neta = la «Ganancia real» de las seis cifras (Ventas − Costos − Gastos − Impuestos). Sin cálculo nuevo.
 */

import { requireLectura } from "@/lib/session-access";
import { conciliacionVentas } from "@/lib/ventas-conciliadas-sql";
import { metasDeVentas, claveMeta, type FuenteMeta } from "@/lib/metas-ventas-sql";
import { aumentoContra, avanceMeta, mesesDelTrimestre, mismoMesAnioPasado, type AvanceMeta, type EstadoMes } from "@/lib/metas-avance";
import { getSeisCifras } from "./seis-cifras";
import { ventasAnioPasadoManual } from "@/lib/ventas-anio-pasado-sql";
import { atencionDelMes, compararVentas, diasCerrados, type AtencionMes, type ComparacionVentas } from "@/lib/comparacion-ventas";
import { datosComparacion } from "@/lib/comparacion-ventas-sql";
import { ventasInternasAtelier } from "@/lib/ventas-juntas-sql";
import { ventasJuntas, type VentasJuntas } from "@/lib/ventas-juntas";
import { avanceTarjeta, diasDeAtencion, PERIODO_REFERENCIA, pesosPorDiaSemana, ventaAlRitmo, type AvanceTarjeta, type DiaVenta } from "@/lib/objetivos-tarjeta";
import { DIAS_ESPERADOS } from "@/lib/kpis/config-sedes";
import { metaDiaria } from "@/lib/meta-diaria";

const SEDES = [{ id: 1, nombre: "Atelier" }, { id: 2, nombre: "Fonavi" }, { id: 3, nombre: "Centro" }];
const hoyLima = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
const diasDelMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();

export type CeldaMetaVentas = AvanceMeta & {
  mes: string;
  estado: EstadoMes;
  fuente: FuenteMeta | null;
  /** Último día con venta cargada (YYYY-MM-DD). */
  hasta: string | null;
  /** El mismo mes del año pasado y lo que se vendió (null si el sistema no tiene esa venta). */
  anioPasado: {
    mes: string; vendido: number | null; estimado: boolean; nota: string | null;
    /** true = la cifra la escribió alguien a mano (manda sobre Byte). */
    aMano: boolean;
    /** Lo que tiene el sistema de ese mes (null si no lo tiene), para poder volver a ese valor. */
    byte: number | null;
    /** true = todos los días de esa venta vienen del reporte de Byte. Si no, la pantalla dice «Sistema». */
    todoByte: boolean;
  };
  /** Cuánto sube la meta contra el mes completo del año pasado, en %. */
  aumentoPct: number | null;
  /** El % que se muestra: contra los mismos días si la sede cierra ese mes. */
  comparacion: ComparacionVentas;
  /** Días que atiende la sede ese mes (null = sin cierres). */
  atencion: AtencionMes | null;
  /** Lo que dice la tarjeta: cómo va, cuánto debería ir y cuánto falta por día (lib/objetivos-tarjeta.ts). */
  avance: AvanceTarjeta;
  /** La meta por día que muestra el panel de la sede (pareja, lib/meta-diaria.ts). null = ese mes no se calcula. */
  metaPanel: { porDia: number; dias: number } | null;
};

export type MetasTrimestre = {
  trimestre: string;
  meses: string[];
  hoy: string;
  /** Fonavi + Atelier como una sola empresa, contra los mismos días del año pasado. null = ese trimestre no lo necesita. */
  juntas: VentasJuntas | null;
  sedes: {
    businessId: number;
    sede: string;
    celdas: CeldaMetaVentas[];
    /** Suma del trimestre: meta (null si algún mes no tiene) y vendido hasta hoy. */
    total: { meta: number | null; vendido: number; pct: number | null; anioPasado: number | null; anioPasadoEstimado: boolean; aumentoPct: number | null };
  }[];
};

export async function getMetasTrimestre(trimestre: string): Promise<{ ok: true; data: MetasTrimestre } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  const meses = mesesDelTrimestre(trimestre);
  if (!meses) return { ok: false, error: "Trimestre inválido." };
  try {
    const hoy = hoyLima();
    const mesHoy = hoy.slice(0, 7);
    const [metas, manuales, cmp, internas] = await Promise.all([
      metasDeVentas(SEDES.map((s) => s.id), meses),
      ventasAnioPasadoManual(SEDES.map((s) => s.id), meses.map(mismoMesAnioPasado)),
      datosComparacion(SEDES.map((s) => s.id), meses, meses.map(mismoMesAnioPasado)),
      ventasInternasAtelier(),
    ]);
    const sedes = await Promise.all(SEDES.map(async (s) => {
      const cerradosSede = new Set([...cmp.cerrados].filter((k) => k.startsWith(`${s.id}|`)).map((k) => k.split("|")[1]));
      // Cuánto vende cada día de la semana: solo hace falta con un mes en curso o para medir el ritmo (así no se consulta de más).
      // El ritmo solo sirve para meses posteriores al periodo con que se mide.
      const conRitmo = (mes: string) => mes > PERIODO_REFERENCIA.hasta.slice(0, 7)
        && cmp.sinComparacion.some((x) => x.businessId === s.id && x.mesDesde <= mismoMesAnioPasado(mes) && mismoMesAnioPasado(mes) <= x.mesHasta);
      const ref = meses.includes(mesHoy) || meses.some(conRitmo) ? await conciliacionVentas(s.id, PERIODO_REFERENCIA.desde, PERIODO_REFERENCIA.hasta) : null;
      const pesos = pesosPorDiaSemana(new Map((ref?.dias ?? []).map((d) => [d.date, d.totalVendido])));
      const celdas = await Promise.all(meses.map(async (mes): Promise<CeldaMetaVentas> => {
        const estado: EstadoMes = mes < mesHoy ? "terminado" : mes === mesHoy ? "en_curso" : "futuro";
        const dm = diasDelMes(mes);
        let vendido = 0;
        let hasta: string | null = null;
        let ventas: DiaVenta[] = [];
        if (estado !== "futuro") {
          const c = await conciliacionVentas(s.id, `${mes}-01`, `${mes}-${String(dm).padStart(2, "0")}`);
          vendido = c?.totalVendido ?? 0;
          ventas = (c?.dias ?? []).map((d) => ({ fecha: d.date, venta: d.totalVendido, parcial: d.parcial }));
          hasta = c?.dias.filter((d) => d.totalVendido > 0).map((d) => d.date).sort().at(-1) ?? null;
        }
        const m = metas.get(claveMeta(s.id, mes)) ?? null;
        // El mismo mes del año pasado, con la misma venta oficial. Sin venta = sin comparación (no se inventa).
        const mesPasado = mismoMesAnioPasado(mes);
        const cp = await conciliacionVentas(s.id, `${mesPasado}-01`, `${mesPasado}-${String(diasDelMes(mesPasado)).padStart(2, "0")}`);
        // La venta escrita a mano manda sobre Byte (9-dic-2026: Jahnn la corrige con su Excel en Objetivos).
        // Sin cifra a mano, Byte. Atelier y Fonavi antes de separarse solo tienen la cifra a mano.
        const byte = cp && cp.totalVendido > 0 ? cp.totalVendido : null;
        const manual = manuales.get(`${s.id}|${mesPasado}`) ?? null;
        const vendidoPasado = manual?.monto ?? byte;
        const cerradosMes = new Set([...cerradosSede, ...[...diasCerrados(s.id, mes, cmp.cierres)].map((d) => `${mes}-${String(d).padStart(2, "0")}`)]);
        const abiertos = diasDeAtencion(mes, cerradosMes);
        const alRitmo = conRitmo(mes) ? ventaAlRitmo(abiertos, pesos) : null;
        const diaCorte = estado === "terminado" ? dm : hasta ? Number(hasta.slice(8, 10)) : 0;
        return {
          mes, estado, fuente: m?.fuente ?? null, hasta,
          anioPasado: { mes: mesPasado, vendido: vendidoPasado, estimado: manual?.estimado ?? false, nota: manual?.nota ?? null, aMano: manual !== null, byte, todoByte: byte !== null && cp!.dias.every((d) => d.totalVendido <= 0 || d.fuente === "byte") }, aumentoPct: aumentoContra(m?.meta ?? null, vendidoPasado),
          atencion: atencionDelMes(s.id, mes, cmp.cierres),
          avance: avanceTarjeta({
            mes, hoy, meta: m?.meta ?? null, ventas, pesos, diasQueReporta: DIAS_ESPERADOS[s.id],
            cerrados: cerradosMes,
          }),
          metaPanel: metaDiaria(mes, m?.meta ?? null, cmp.pausados.filter((x) => x.businessId === s.id)),
          comparacion: compararVentas({
            businessId: s.id, mes, mesPasado, meta: m?.meta ?? null, ventaMesCompleto: vendidoPasado,
            ventasDiarias: new Map((cp?.dias ?? []).map((d) => [d.date, d.totalVendido])),
            cierres: cmp.cierres, sinComparacion: cmp.sinComparacion,
            cerradosAnioPasado: cerradosSede,
            ritmo: alRitmo === null ? null : { monto: alRitmo, anio: PERIODO_REFERENCIA.desde.slice(0, 4), diasAtencion: abiertos.length },
          }),
          ...avanceMeta({ meta: m?.meta ?? null, vendido, diasDelMes: dm, diaCorte, estado }) };
      }));
      const metaTotal = celdas.every((c) => c.meta !== null) ? celdas.reduce((t, c) => t + (c.meta ?? 0), 0) : null;
      const vendidoTotal = celdas.reduce((t, c) => t + c.vendido, 0);
      const pasadoEstimado = celdas.some((c) => c.anioPasado.estimado);
      const pasadoTotal = celdas.every((c) => c.anioPasado.vendido !== null) ? celdas.reduce((t, c) => t + (c.anioPasado.vendido ?? 0), 0) : null;
      return {
        businessId: s.id,
        sede: s.nombre,
        celdas,
        total: { meta: metaTotal, vendido: vendidoTotal, pct: metaTotal ? (vendidoTotal / metaTotal) * 100 : null, anioPasado: pasadoTotal, anioPasadoEstimado: pasadoEstimado, aumentoPct: aumentoContra(metaTotal, pasadoTotal) },
      };
    }));
    const juntas = ventasJuntas({
      meses, internas,
      atelier: sedes.find((s) => s.businessId === 1)?.celdas ?? [],
      fonavi: sedes.find((s) => s.businessId === 2)?.celdas ?? [],
    });
    return { ok: true, data: { trimestre, meses, hoy, juntas, sedes } };
  } catch (e) {
    console.error("[getMetasTrimestre] failed:", e);
    return { ok: false, error: "No se pudo leer el avance de las metas." };
  }
}

export type CeldaUtilidad = {
  ventas: number | null;
  utilidad: number | null;
  pct: number | null;
  /** El mes no está completo en el Excel: la cifra puede cambiar. */
  provisional: boolean;
  /** Por qué no hay cifra (sin Excel, sin gastos…). */
  sinCifraPorque: string | null;
};

export type UtilidadMeses = {
  meses: string[];
  sedes: { sede: string; celdas: CeldaUtilidad[] }[];
  grupo: CeldaUtilidad[];
};

/** La utilidad neta de cada sede en los `n` meses que terminan en `hasta` (incluido). */
export async function getUtilidadNetaMeses(hasta: string, n = 6): Promise<{ ok: true; data: UtilidadMeses } | { ok: false; error: string }> {
  if (!(await requireLectura())) return { ok: false, error: "Solo dirección." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(hasta) || !Number.isInteger(n) || n < 1 || n > 12) return { ok: false, error: "Periodo inválido." };
  const [y, m] = hasta.split("-").map(Number);
  const meses = Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1)).toISOString().slice(0, 7));
  try {
    const cifras = await Promise.all(meses.map((mes) => getSeisCifras(mes)));
    const sedes = SEDES.map((s) => ({
      sede: s.nombre,
      celdas: cifras.map((r): CeldaUtilidad => {
        const c = r.ok ? r.data.sedes.find((x) => x.businessId === s.id) : undefined;
        if (!c) return { ventas: null, utilidad: null, pct: null, provisional: false, sinCifraPorque: "No se pudo calcular." };
        const hay = c.conResultado && c.ganancia !== null;
        return {
          ventas: c.ventas,
          utilidad: hay ? c.ganancia : null,
          pct: hay ? c.gananciaPct : null,
          provisional: hay && !c.mesCompleto,
          sinCifraPorque: hay ? null : c.sinResultadoPorque ?? "Faltan datos del mes.",
        };
      }),
    }));
    const grupo = cifras.map((r): CeldaUtilidad => {
      if (!r.ok) return { ventas: null, utilidad: null, pct: null, provisional: false, sinCifraPorque: "No se pudo calcular." };
      const g = r.data.grupo;
      // El grupo solo es la suma si las tres sedes tienen cifra.
      if (g.ganancia === null || g.sinResultado.length > 0) {
        return { ventas: g.ventas, utilidad: null, pct: null, provisional: false, sinCifraPorque: "Falta alguna sede." };
      }
      return { ventas: g.ventas, utilidad: g.ganancia, pct: g.gananciaPct, provisional: g.provisional, sinCifraPorque: null };
    });
    return { ok: true, data: { meses, sedes, grupo } };
  } catch (e) {
    console.error("[getUtilidadNetaMeses] failed:", e);
    return { ok: false, error: "No se pudo leer la utilidad neta." };
  }
}
