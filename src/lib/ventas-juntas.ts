/**
 * Fonavi + Atelier como una sola empresa · cálculo PURO (27-dic-2026, pedido de Jahnn).
 *
 * Hasta el 15 de marzo de 2026 eran una sola empresa, y lo que Atelier entregaba a Fonavi no era una venta.
 * Para comparar parejo, a la suma de las dos se le quita lo que Atelier le vende a Fonavi:
 *   · Meta juntas = meta Atelier + meta Fonavi − fracción × meta Atelier.
 *   · Año pasado = venta de las dos − fracción × lo que Atelier vendió cuando ya estaba separado.
 * Las cifras son datos (lib/ventas-juntas-sql.ts): este repositorio es público.
 */

import type { ComparacionVentas } from "@/lib/comparacion-ventas";

export type VentasInternas = {
  /** Qué parte de lo que vende Atelier va a Fonavi (0–1). */
  fraccion: number;
  /** Mes del año pasado → venta de las dos juntas solo en esos días (YYYY-MM-DD). Para los meses con cierres. */
  mismosDias: Record<string, { desde: string; hasta: string; monto: number }>;
  /** Mes del año pasado → lo que vendió Atelier cuando ya estaba separado de Fonavi. */
  atelierSeparado: Record<string, number>;
};

export type FilaJuntas = { mes: string; /** Días del mes que se comparan. null = el mes completo. */ dias: { desde: number; hasta: number } | null; antes: number | null; meta: number | null; pct: number | null };
/** fraccion null = el dato no está cargado: no se inventa. */
export type VentasJuntas = { fraccion: number | null; filas: FilaJuntas[] };

type Celda = {
  mes: string; meta: number | null; comparacion: ComparacionVentas;
  anioPasado: { mes: string; vendido: number | null };
  atencion: { dias: number } | null;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const diasDelMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();

/** null si ningún mes del trimestre necesita verlas juntas (las dos con el año pasado repartido). */
export function ventasJuntas(p: { meses: string[]; atelier: Celda[]; fonavi: Celda[]; internas: VentasInternas | null }): VentasJuntas | null {
  const repartida = (c: Celda | undefined) => c?.comparacion.tipo === "ritmo" || c?.comparacion.tipo === "sin_comparacion";
  const pares = p.meses.map((mes) => ({ mes, a: p.atelier.find((c) => c.mes === mes), f: p.fonavi.find((c) => c.mes === mes) }))
    .filter((x): x is { mes: string; a: Celda; f: Celda } => repartida(x.a) && repartida(x.f));
  if (pares.length === 0) return null;
  const x = p.internas;
  return {
    fraccion: x?.fraccion ?? null,
    filas: x === null ? pares.map(({ mes }) => ({ mes, dias: null, antes: null, meta: null, pct: null })) : pares.map(({ mes, a, f }) => {
      const pasado = a.anioPasado.mes;
      const conCierres = a.atencion !== null || f.atencion !== null;
      const suyos = x.mismosDias[pasado];
      const dias = conCierres && suyos ? { desde: Number(suyos.desde.slice(8, 10)), hasta: Number(suyos.hasta.slice(8, 10)) } : null;
      // Con cierres solo vale la venta de esos mismos días: si los días no coinciden, no hay cifra.
      const coincide = (c: Celda) => dias !== null && dias.hasta - dias.desde + 1 === (c.atencion?.dias ?? diasDelMes(mes));
      const venta = conCierres ? (coincide(a) && coincide(f) ? suyos.monto : null)
        : a.anioPasado.vendido !== null && f.anioPasado.vendido !== null ? a.anioPasado.vendido + f.anioPasado.vendido : null;
      const antes = venta === null ? null : r2(venta - x.fraccion * (x.atelierSeparado[pasado] ?? 0));
      const meta = a.meta === null || f.meta === null ? null : r2(a.meta + f.meta - x.fraccion * a.meta);
      return { mes, dias, antes, meta, pct: antes !== null && antes > 0 && meta !== null ? (meta / antes - 1) * 100 : null };
    }),
  };
}

/** De qué se compone la meta de Atelier. null si falta la meta o el dato. */
export function partesDeAtelier(meta: number | null, fraccion: number | null): { fonavi: { monto: number; pct: number }; resto: { monto: number; pct: number } } | null {
  if (meta === null || meta <= 0 || fraccion === null) return null;
  const fonavi = r2(meta * fraccion);
  return { fonavi: { monto: fonavi, pct: fraccion * 100 }, resto: { monto: r2(meta - fonavi), pct: (1 - fraccion) * 100 } };
}

/** Lee el ajuste guardado. null si no tiene la forma esperada: mejor sin cifra que con una mala. */
export function leerVentasInternas(v: unknown): VentasInternas | null {
  if (typeof v !== "object" || v === null) return null;
  const x = v as Partial<VentasInternas>;
  const monto = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;
  const fecha = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (typeof x.fraccion !== "number" || !(x.fraccion > 0 && x.fraccion < 1)) return null;
  const mismosDias = x.mismosDias ?? {}, atelierSeparado = x.atelierSeparado ?? {};
  if (!Object.values(mismosDias).every((d) => fecha(d?.desde) && fecha(d?.hasta) && monto(d?.monto))) return null;
  if (!Object.values(atelierSeparado).every(monto)) return null;
  return { fraccion: x.fraccion, mismosDias, atelierSeparado };
}
