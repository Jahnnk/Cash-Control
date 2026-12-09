/**
 * Objetivos mensuales · presupuesto de la celda (pedido de Jahnn, 9-dic-2026) · cálculo PURO.
 *
 * Cada celda (sede × mes) muestra el MISMO presupuesto de «Gastos del mes» (presupuesto_mes +
 * presupuesto_linea), agrupado en tres: gastos fijos, gastos variables y pagos de préstamos.
 * Un solo dueño: aquí no se guarda nada aparte; editar aquí cambia las mismas líneas.
 *
 *   · El grupo sale de la lista única (rubroDe): Variable → variables; Financiamiento → préstamos;
 *     fijo, impuestos y lo no clasificado → fijos. Inversión, ahorro y lo que no es gasto quedan fuera.
 *   · Saldo = presupuesto − gastado. Alerta si lo gastado pasa el presupuesto.
 *   · Sugerencia SOLO con datos confiables: 3 meses cerrados con el Excel completo y con venta.
 *     Atelier y Fonavi antes de abril de 2026 no cuentan (eran una sola empresa). Si no, «pendiente».
 */

import { CATEGORIAS_PRESUPUESTABLES, montoDe, sugerir, type Linea, type MesHistorial } from "./presupuesto";
import { rubroDe } from "./seis-cifras";

export type Grupo = "fijos" | "variables" | "prestamos";
export const GRUPOS: Grupo[] = ["fijos", "variables", "prestamos"];
export const NOMBRE_GRUPO: Record<Grupo, string> = { fijos: "Gastos fijos", variables: "Gastos variables", prestamos: "Pagos de préstamos" };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** El grupo de una categoría (null = no entra en ninguno de los tres). */
export function grupoDe(categoria: string): Grupo | null {
  const r = rubroDe(categoria);
  if (r === "costos") return "variables";
  if (r === "deudas") return "prestamos";
  if (r === "gastos" || r === "impuestos") return "fijos";
  return null;
}

/** Las categorías presupuestables de cada grupo, en el orden de la lista. */
export const CATEGORIAS_DE_GRUPO: Record<Grupo, string[]> = {
  fijos: CATEGORIAS_PRESUPUESTABLES.filter((c) => grupoDe(c) === "fijos"),
  variables: CATEGORIAS_PRESUPUESTABLES.filter((c) => grupoDe(c) === "variables"),
  prestamos: CATEGORIAS_PRESUPUESTABLES.filter((c) => grupoDe(c) === "prestamos"),
};

export type Estado = "ok" | "cerca" | "excedido" | "sin-plan" | "pendiente";

export type FilaGrupo = {
  /** null = ninguna categoría del grupo tiene presupuesto. */
  presupuesto: number | null;
  real: number;
  /** presupuesto − real (null sin presupuesto). Negativo = se pasó. */
  saldo: number | null;
  estado: Estado;
};

/** Cuánto se usó: «cerca» desde el 90%, «excedido» si pasa el presupuesto (con S/ 0.50 de holgura). */
export function estadoDe(presupuesto: number | null, real: number): Estado {
  if (presupuesto === null || presupuesto <= 0) return real > 0.5 ? "sin-plan" : "pendiente";
  if (real > presupuesto + 0.5) return "excedido";
  if (real >= presupuesto * 0.9) return "cerca";
  return "ok";
}

export function filaGrupo(presupuesto: number | null, real: number): FilaGrupo {
  const p = presupuesto !== null && presupuesto > 0 ? r2(presupuesto) : null;
  return { presupuesto: p, real: r2(real), saldo: p !== null ? r2(p - real) : null, estado: estadoDe(p, real) };
}

/**
 * La venta con la que los % se pasan a soles: la real si el mes ya cerró y tiene venta; si no, la esperada
 * (la misma regla que «Gastos del mes»).
 */
export function ventaBaseDe(ventaEsperada: number | null, ventaReal: number | null, mesCerrado: boolean): number | null {
  if (mesCerrado && ventaReal !== null && ventaReal > 0) return ventaReal;
  return ventaEsperada !== null && ventaEsperada > 0 ? ventaEsperada : null;
}

export type ResumenCelda = Record<Grupo, FilaGrupo> & { total: FilaGrupo };

/** Las tres filas y el total de una celda, con las líneas del presupuesto y lo gastado por categoría. */
export function resumenCelda(lineas: Linea[], real: Record<string, number>, ventaBase: number | null): ResumenCelda {
  const p: Record<Grupo, number | null> = { fijos: null, variables: null, prestamos: null };
  const g: Record<Grupo, number> = { fijos: 0, variables: 0, prestamos: 0 };
  for (const l of lineas) {
    const grupo = grupoDe(l.categoria);
    const m = grupo ? montoDe(l, ventaBase) : null;
    if (grupo && m !== null && m > 0) p[grupo] = (p[grupo] ?? 0) + m;
  }
  for (const [categoria, monto] of Object.entries(real)) {
    const grupo = grupoDe(categoria);
    if (grupo) g[grupo] += monto;
  }
  const filas = Object.fromEntries(GRUPOS.map((x) => [x, filaGrupo(p[x], g[x])])) as Record<Grupo, FilaGrupo>;
  const conPlan = GRUPOS.filter((x) => filas[x].presupuesto !== null);
  const total = filaGrupo(conPlan.length ? conPlan.reduce((t, x) => t + filas[x].presupuesto!, 0) : null, GRUPOS.reduce((t, x) => t + g[x], 0));
  return { ...filas, total };
}

// ─── Sugerencia: solo con datos confiables ─────────────────────────────

export const MESES_PARA_SUGERIR = 3;

export type MesBase = MesHistorial & { businessId: number; mesCompleto: boolean; conResultado: boolean };

/** Un mes sirve para sugerir si cerró con el Excel completo, tiene resultado y venta, y la sede ya era una empresa aparte. */
export function mesConfiable(m: MesBase): boolean {
  const unaSola = (m.businessId === 1 || m.businessId === 2) && m.mes < "2026-04";
  return !unaSola && m.mesCompleto && m.conResultado && (m.ventas ?? 0) > 0 && Object.keys(m.real).length > 0;
}

export type Sugerencia =
  | { confiable: true; meses: string[]; lineas: Linea[] }
  | { confiable: false; porque: string };

/** Lo que se sugiere por categoría (promedio de fijos en S/, variables en % de la venta), o por qué no. */
export function sugerenciaConfiable(meses: MesBase[]): Sugerencia {
  const buenos = meses.filter(mesConfiable);
  if (buenos.length < MESES_PARA_SUGERIR) {
    const faltan = meses.filter((m) => !mesConfiable(m)).map((m) => m.mes);
    return { confiable: false, porque: faltan.length
      ? `Pendiente: faltan meses cerrados con el Excel completo (${faltan.join(", ")}).`
      : `Pendiente: hacen falta ${MESES_PARA_SUGERIR} meses cerrados con datos.` };
  }
  return { confiable: true, meses: buenos.map((m) => m.mes), lineas: sugerir(buenos).lineas.filter((l) => grupoDe(l.categoria) !== null) };
}

/**
 * Junta lo editado con lo que ya tiene el presupuesto: solo cambian las categorías editadas; las demás
 * (inversión, ahorro…) y la parte del administrador (topeCaja) se quedan. valor null o 0 = quitar la línea.
 */
export function mezclarLineas(actuales: Linea[], cambios: { categoria: string; valor: number | null; modo: Linea["modo"] }[]): Linea[] {
  const porCat = new Map(actuales.map((l) => [l.categoria, l]));
  for (const c of cambios) {
    if (c.valor === null || !(c.valor > 0)) { porCat.delete(c.categoria); continue; }
    const antes = porCat.get(c.categoria);
    porCat.set(c.categoria, { ...antes, categoria: c.categoria, modo: c.modo, valor: r2(c.valor) });
  }
  return [...porCat.values()];
}
