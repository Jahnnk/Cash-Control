/**
 * Objetivos mensuales · lo que dice cada tarjeta (sede × mes) · cálculo PURO (27-dic-2026, pedido de Jahnn).
 *
 * En cinco segundos: cuánto hay que vender, cómo vamos y si se gana dinero.
 *   · La meta del mes se reparte entre los días de atención según lo que la sede vende cada día de la semana
 *     (promedio del PERIODO_REFERENCIA; un día sin venta cuenta como cero). La suma da exactamente la meta.
 *   · «Debería ir» = las metas de los días hasta la fecha de corte (el último día completo cargado, nunca hoy).
 *   · «Falta por día» = (meta − vendido) ÷ días de atención que quedan.
 *   · EBITDA si se cumple la meta = meta − presupuesto que entra en el EBITDA (costos y gastos; sin impuestos,
 *     préstamos, inversión, ahorro ni utilidades a socios).
 */

import { montoDe, type Linea } from "./presupuesto";
import { rubroDe } from "./seis-cifras";
import { MARGEN_OJO, type EstadoMes, type TonoMeta } from "./metas-avance";

/** Los meses con que se mide cuánto vende cada sede cada día de la semana. Para cambiarlos, basta esta línea. */
export const PERIODO_REFERENCIA = { desde: "2026-04-01", hasta: "2026-11-30" };

const cent = (n: number) => Math.round(n * 100);
const diaSemana = (fecha: string) => new Date(`${fecha}T00:00:00Z`).getUTCDay();
const suma = (xs: number[]) => xs.reduce((t, x) => t + x, 0);

/** Todas las fechas entre dos días, los dos incluidos (YYYY-MM-DD). */
export function fechasEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  for (const d = new Date(`${desde}T00:00:00Z`); d.toISOString().slice(0, 10) <= hasta; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

/** Los días del mes en que la sede atiende. */
export function diasDeAtencion(mes: string, cerrados: ReadonlySet<string>): string[] {
  const [y, m] = mes.split("-").map(Number);
  const fin = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return fechasEntre(`${mes}-01`, fin).filter((f) => !cerrados.has(f));
}

/** Venta promedio de cada día de la semana (0 = domingo). Los días sin venta cuentan como cero. */
export function pesosPorDiaSemana(ventas: ReadonlyMap<string, number>, periodo = PERIODO_REFERENCIA): number[] {
  const total = Array<number>(7).fill(0), dias = Array<number>(7).fill(0);
  for (const f of fechasEntre(periodo.desde, periodo.hasta)) {
    dias[diaSemana(f)]++;
    total[diaSemana(f)] += Math.max(0, ventas.get(f) ?? 0);
  }
  return total.map((t, i) => (dias[i] > 0 ? t / dias[i] : 0));
}

/** Lo que la sede vendería esos días a su ritmo: el promedio de cada día de la semana. null = sin historia. */
export function ventaAlRitmo(dias: string[], pesos: number[]): number | null {
  const total = suma(dias.map((f) => pesos[diaSemana(f)] ?? 0));
  return total > 0 ? cent(total) / 100 : null;
}

/** La meta de cada día de atención. Suma exactamente la meta; sin historia, en partes iguales. */
export function repartirMeta(meta: number, dias: string[], pesos: number[]): Map<string, number> {
  const out = new Map<string, number>();
  let w = dias.map((f) => pesos[diaSemana(f)] ?? 0);
  if (suma(w) <= 0) w = dias.map(() => 1);
  const total = suma(w), metaCent = cent(meta);
  let peso = 0, repartido = 0;
  dias.forEach((f, i) => {
    peso += w[i];
    // Se redondea lo acumulado, no cada día: así los céntimos cuadran con la meta.
    const hasta = i === dias.length - 1 ? metaCent : Math.round((metaCent * peso) / total);
    out.set(f, (hasta - repartido) / 100);
    repartido = hasta;
  });
  return out;
}

export type EstadoTarjeta = "por-empezar" | "sin-datos" | "sin-meta" | "en-meta" | "cerca" | "por-debajo";
export const TEXTO_ESTADO: Record<EstadoTarjeta, string> = {
  "por-empezar": "Por empezar", "sin-datos": "Sin ventas cargadas", "sin-meta": "Sin meta",
  "en-meta": "En meta", cerca: "Cerca", "por-debajo": "Por debajo",
};

export type DiaVenta = { fecha: string; venta: number; /** El reporte se subió antes del cierre: el día está incompleto. */ parcial?: boolean };

export type AvanceTarjeta = {
  estado: EstadoTarjeta;
  vendido: number;
  /** Vendido ÷ meta, en %. */
  pct: number | null;
  /** Último día completo cargado. */
  corte: string | null;
  deberia: number | null;
  /** Días de atención sin venta cargada (o cargada a medias) hasta el corte. */
  faltan: string[];
  /** Días de atención del mes y los que quedan después del corte. */
  diasAtencion: number;
  diasQuedan: number;
  /** meta − vendido, nunca negativo. */
  falta: number | null;
  /** null si la meta ya se cumplió, si no quedan días o si no hay meta. */
  faltaPorDia: number | null;
  cumplida: boolean;
};

export function avanceTarjeta(p: {
  mes: string; hoy: string; meta: number | null;
  ventas: DiaVenta[];
  /** Fechas del mes en que la sede no atiende. */
  cerrados: ReadonlySet<string>;
  pesos: number[];
  /** Días de la semana en que se espera el reporte (0 = domingo). Por defecto, todos. */
  diasQueReporta?: number[];
}): AvanceTarjeta {
  const meta = p.meta !== null && p.meta > 0 ? p.meta : null;
  const dias = diasDeAtencion(p.mes, p.cerrados);
  const fase: EstadoMes = p.mes < p.hoy.slice(0, 7) ? "terminado" : p.mes === p.hoy.slice(0, 7) ? "en_curso" : "futuro";
  const base: AvanceTarjeta = {
    estado: "por-empezar", vendido: 0, pct: null, corte: null, deberia: null, faltan: [],
    diasAtencion: dias.length, diasQuedan: dias.length, falta: meta,
    faltaPorDia: meta !== null && dias.length > 0 ? meta / dias.length : null, cumplida: false,
  };
  if (fase === "futuro" || dias.length === 0 || p.hoy <= dias[0]) return base;

  const seReporta = (f: string) => p.diasQueReporta?.includes(diaSemana(f)) ?? true;
  // Desde el primer día de atención y sin el día en curso. Un día en cero es un día sin cargar: se avisa, no se cuenta como venta.
  const ventas = p.ventas.filter((v) => v.venta > 0 && v.fecha.startsWith(`${p.mes}-`) && v.fecha >= dias[0] && v.fecha < p.hoy);
  const corte = ventas.filter((v) => !v.parcial).map((v) => v.fecha).sort().at(-1) ?? null;
  if (corte === null) {
    const quedan = fase === "terminado" ? 0 : dias.filter((f) => f >= p.hoy).length;
    return {
      ...base, estado: meta === null ? "sin-meta" : "sin-datos", diasQuedan: quedan, faltaPorDia: null,
      faltan: fase === "terminado" ? [] : dias.filter((f) => f < p.hoy && seReporta(f)),
    };
  }

  const contadas = ventas.filter((v) => v.fecha <= corte);
  const vendido = suma(contadas.map((v) => cent(v.venta))) / 100;
  const completos = new Set(contadas.filter((v) => !v.parcial).map((v) => v.fecha));
  // En un mes terminado, los últimos días sin cargar también faltan.
  const hasta = fase === "terminado" ? dias[dias.length - 1] : corte;
  const faltan = dias.filter((f) => f <= hasta && !completos.has(f) && seReporta(f));
  const diasQuedan = fase === "terminado" ? 0 : dias.filter((f) => f > corte).length;
  if (meta === null) return { ...base, estado: "sin-meta", vendido, corte, faltan, diasQuedan, falta: null, faltaPorDia: null };

  const deberia = suma([...repartirMeta(meta, dias, p.pesos)].filter(([f]) => f <= hasta).map(([, m]) => cent(m))) / 100;
  const cumplida = cent(vendido) >= cent(meta);
  const falta = Math.max(0, cent(meta) - cent(vendido)) / 100;
  // Sin meta acumulada todavía (la sede no vende ese día de la semana) no hay atraso posible.
  const razon = deberia > 0 ? vendido / deberia : 1;
  return {
    estado: razon >= 1 ? "en-meta" : razon >= MARGEN_OJO ? "cerca" : "por-debajo",
    vendido, pct: (vendido / meta) * 100, corte, deberia, faltan,
    diasAtencion: dias.length, diasQuedan, falta, cumplida,
    faltaPorDia: !cumplida && diasQuedan > 0 ? falta / diasQuedan : null,
  };
}

// ───────────── EBITDA si se cumple la meta ─────────────

/** Las líneas del presupuesto que entran en el EBITDA: costos y gastos. */
export const lineasDelEbitda = (lineas: Linea[]) => lineas.filter((l) => ["costos", "gastos"].includes(rubroDe(l.categoria)));

export type EbitdaEsperado = {
  presupuesto: number;
  ebitda: number;
  pct: number;
  /** null = el mes no tiene EBITDA objetivo. */
  gastoPermitido: number | null;
  /** Cuánto pasa el presupuesto al gasto permitido (0 = no pasa). */
  pasado: number;
  tono: TonoMeta;
  texto: string;
};

/** null si falta la meta o el presupuesto. Las categorías en % se calculan con ESTA meta. */
export function ebitdaEsperado(meta: number | null, lineas: Linea[], objetivoPct: number | null): EbitdaEsperado | null {
  const suyas = lineasDelEbitda(lineas);
  if (meta === null || meta <= 0 || suyas.length === 0) return null;
  const presupuesto = suma(suyas.map((l) => cent(montoDe(l, meta) ?? 0))) / 100;
  const ebitda = (cent(meta) - cent(presupuesto)) / 100;
  const gastoPermitido = objetivoPct === null ? null : cent(meta * (1 - objetivoPct / 100)) / 100;
  const exceso = gastoPermitido === null ? 0 : (cent(presupuesto) - cent(gastoPermitido)) / 100;
  // Menos de medio sol es redondeo, no un presupuesto pasado.
  const pasado = exceso >= 0.5 ? exceso : 0;
  // Perder plata es rojo siempre, aunque el objetivo también sea negativo.
  const [tono, texto]: [TonoMeta, string] = ebitda < 0 ? ["mal", "Pérdida"]
    : objetivoPct === null ? ["neutro", "Sin objetivo"]
    // Un objetivo de perder plata no es un logro: lo decide la dirección (27-dic-2026).
    : objetivoPct < 0 ? ["ojo", "Objetivo por revisar"]
    : pasado > 0 ? ["ojo", "Debajo del objetivo"] : ["bien", "Llega al objetivo"];
  return { presupuesto, ebitda, pct: (ebitda / meta) * 100, gastoPermitido, pasado, tono, texto };
}

// ───────────── Suma de sedes ─────────────

export type SumaMetas = { meta: number; /** Sedes sin meta en ese periodo: la suma no las incluye. */ sinMeta: string[] };

/** La meta de cada mes y del trimestre, sumando solo las sedes recibidas (las que el usuario puede ver). */
export function sumaDeSedes(meses: string[], sedes: { sede: string; celdas: { mes: string; meta: number | null }[] }[]): { trimestre: SumaMetas; porMes: (SumaMetas & { mes: string })[] } {
  const porMes = meses.map((mes) => {
    const metas = sedes.map((s) => ({ sede: s.sede, meta: s.celdas.find((c) => c.mes === mes)?.meta ?? null }));
    return { mes, meta: suma(metas.map((x) => cent(x.meta ?? 0))) / 100, sinMeta: metas.filter((x) => x.meta === null).map((x) => x.sede) };
  });
  return { porMes, trimestre: { meta: suma(porMes.map((m) => cent(m.meta))) / 100, sinMeta: [...new Set(porMes.flatMap((m) => m.sinMeta))] } };
}
