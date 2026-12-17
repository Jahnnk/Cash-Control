/**
 * ALERTA POR COSTO + REGLA DE LA CASA · MOTOR (puro). Pedido de Jahnn, 17-dic-2026: «¿cuándo subir?» no debe salir
 * de una opinión («subamos») sino de un dato. La alerta mira cuánto subió cada insumo en los últimos 90 días
 * (historial insumos_precios: cada cambio de precio en Recetas y costos es una foto) y qué productos de la carta lo
 * llevan (desglose de costos_carta). La regla de la casa es la política escrita para subir precios; el cuadro
 * dice si los precios que armaste la cumplen.
 */

import { preciosVigentes, type FotoConArchivo } from "./precios-vigentes";
import { riesgoDe } from "./subida-precios";
import { SEMANAS_MES, type FilaNuevaCarta, type ProductoNuevaCarta } from "./nueva-carta";

/** Desde cuánto un alza de insumo dispara la alerta. */
export const UMBRAL_ALZA_PCT = 10;
export const VENTANA_DIAS = 90;
/** Un producto al que el alza le sube menos de un céntimo por unidad no se lista (solo se cuenta). */
export const MINIMO_POR_UNIDAD = 0.01;

/** Lo que lleva un producto de la carta: insumo (por SKU de su hoja) y cuánto pesa en su costo. */
export type InsumosDeProducto = { ref: string; origen: "Atelier" | "Cafetería"; aportes: { sku: string; costo: number }[] };

/** La última compra real de un insumo (Control de Caja), en la unidad del insumo. */
export type CompraInsumo = { origen: "Atelier" | "Cafetería"; sku: string; precio: number; fecha: string; proveedor: string };

export type ProductoAfectado = {
  ref: string;
  nombre: string;
  /** Costo extra por unidad por esta alza (S/, aprox.: el peso del insumo en el costo de hoy). */
  extraUnidad: number;
  /** Insumos ÷ precio hoy (%) y la meta del producto. */
  insumosPct: number;
  metaPct: number;
  pasaMeta: boolean;
};

export type AlertaInsumo = {
  /** «receta»: el precio de la receta subió. «compra»: Control de Caja compró más caro que la receta (falta actualizarla). */
  fuente: "receta" | "compra";
  /** Para «compra»: a quién se compró. */
  proveedor?: string;
  origen: "Atelier" | "Cafetería";
  sku: string;
  nombre: string;
  unidad: string;
  desde: string;
  antes: number;
  ahora: number;
  alzaPct: number;
  productos: ProductoAfectado[];
  /** Productos que lo llevan pero les sube menos de un céntimo por unidad. */
  menores: number;
  /** Costo extra al mes en Fonavi + Centro con lo que se vende hoy (S/). */
  extraMes: number;
};

export type AlertaCosto = {
  alertas: AlertaInsumo[];
  /** Insumos que subieron pero no llevan ningún producto de la carta de mesa. */
  sinCarta: number;
  extraMes: number;
  /** Productos distintos afectados y cuántos de ellos pasan su meta de insumos. */
  productos: number;
  pasanMeta: number;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const clave = (origen: string, sku: string) => `${origen}|${sku.trim().toUpperCase()}`;

export function restarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Dos señales, las dos con `UMBRAL_ALZA_PCT` o más y con los productos de la carta que llevan el insumo:
 *   · «receta»: el precio de la receta hoy contra el de hace `VENTANA_DIAS` días (o el primero guardado, si es más nuevo).
 *   · «compra»: el precio típico de las compras de Control de Caja (ya filtrado por «Precios por revisar») contra la receta.
 */
export function alertaPorCosto(
  fotos: FotoConArchivo[], hoy: string, insumos: InsumosDeProducto[], productos: ProductoNuevaCarta[],
  nombres: Map<string, string> = new Map(), compras: CompraInsumo[] = [],
): AlertaCosto {
  const corte = restarDias(hoy, VENTANA_DIAS);
  const ahora = preciosVigentes(fotos);
  const antes = new Map(preciosVigentes(fotos.filter((f) => f.fecha <= corte)).map((v) => [clave(v.origen, v.sku), v]));
  const primero = new Map<string, FotoConArchivo>();
  for (const f of [...fotos].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const k = clave(f.origen, f.sku);
    if (!primero.has(k) && f.precio > 0) primero.set(k, f);
  }
  const porRef = new Map(productos.map((p) => [p.ref, p]));
  const usos = new Map<string, { p: ProductoNuevaCarta; peso: number }[]>();
  for (const i of insumos) {
    const p = porRef.get(i.ref);
    const total = i.aportes.reduce((a, x) => a + Math.max(0, x.costo), 0);
    if (!p || p.costo === null || total <= 0) continue;
    for (const a of i.aportes) {
      if (!(a.costo > 0)) continue;
      const k = clave(i.origen, a.sku);
      const l = usos.get(k) ?? [];
      const ya = l.find((x) => x.p.ref === p.ref);
      if (ya) ya.peso += a.costo / total; else l.push({ p, peso: a.costo / total });
      usos.set(k, l);
    }
  }

  // Lo que un alza le suma a cada producto: su costo × el peso del insumo × f.
  const afectar = (k: string, f: number) => {
    let extraMes = 0;
    const afectados = (usos.get(k) ?? []).map(({ p, peso }) => {
      const extraUnidad = r2((p.costo ?? 0) * peso * f);
      const u = Object.values(p.unidades).reduce((x, y) => x + y, 0) * SEMANAS_MES;
      extraMes += u * extraUnidad;
      const insumosPct = r1(((p.costo ?? 0) / p.precio) * 100);
      return { ref: p.ref, nombre: p.nombre, extraUnidad, insumosPct, metaPct: p.metaPct, pasaMeta: insumosPct > p.metaPct };
    }).sort((x, y) => Number(y.pasaMeta) - Number(x.pasaMeta) || y.extraUnidad - x.extraUnidad);
    const visibles = afectados.filter((p) => p.extraUnidad >= MINIMO_POR_UNIDAD);
    return { productos: visibles, menores: afectados.length - visibles.length, extraMes: Math.round(extraMes) };
  };

  const alertas: AlertaInsumo[] = [];
  let sinCarta = 0;
  const vigente = new Map(ahora.map((v) => [clave(v.origen, v.sku), v]));
  for (const v of ahora) {
    const k = clave(v.origen, v.sku);
    const a = antes.get(k) ?? primero.get(k);
    if (!a || a.unidad !== v.unidad || !(a.precio > 0) || a.fecha >= v.fecha) continue;
    const alzaPct = r1((v.precio / a.precio - 1) * 100);
    if (alzaPct < UMBRAL_ALZA_PCT) continue;
    if (!usos.has(k)) { sinCarta++; continue; }
    // El costo de hoy ya trae el alza: lo que el insumo sumó = su parte del costo × alza ÷ (1 + alza).
    alertas.push({
      fuente: "receta", origen: v.origen, sku: v.sku, nombre: nombres.get(k) ?? v.nombre, unidad: v.unidad,
      desde: a.fecha, antes: a.precio, ahora: v.precio, alzaPct, ...afectar(k, alzaPct / (100 + alzaPct)),
    });
  }
  // Compras de Control de Caja (17-dic-2026, decisión de Jahnn: Luis registra sus compras ahí y Jahnn confirma el
  // precio en Recetas). Llegan ya filtradas por «Precios por revisar» (precio típico, margen por tipo de insumo y
  // S/ 20 al mes): aquí solo se ve qué productos toca. Lo que suma = costo × peso × diferencia.
  for (const c of compras) {
    const k = clave(c.origen, c.sku);
    const v = vigente.get(k);
    if (!v || !(v.precio > 0) || c.fecha < corte) continue;
    const alzaPct = r1((c.precio / v.precio - 1) * 100);
    if (!(alzaPct > 0)) continue;
    if (!usos.has(k)) { sinCarta++; continue; }
    alertas.push({
      fuente: "compra", proveedor: c.proveedor, origen: c.origen, sku: c.sku, nombre: nombres.get(k) ?? v.nombre, unidad: v.unidad,
      desde: c.fecha, antes: v.precio, ahora: r2(c.precio), alzaPct, ...afectar(k, alzaPct / 100),
    });
  }
  alertas.sort((x, y) => y.extraMes - x.extraMes || y.alzaPct - x.alzaPct);
  const refs = new Map<string, boolean>();
  for (const al of alertas) for (const p of al.productos) refs.set(p.ref, p.pasaMeta);
  return {
    alertas, sinCarta,
    extraMes: alertas.reduce((s, x) => s + x.extraMes, 0),
    productos: refs.size,
    pasanMeta: [...refs.values()].filter(Boolean).length,
  };
}

/**
 * LA REGLA DE LA CASA para subir precios (propuesta de Claude aprobada por Jahnn, 17-dic-2026).
 * Dos rondas al año en fechas fijas, tope por producto, anclas al final, receta antes que precio.
 */
export const TOPE_REGLA_PCT = 10;
/** Meses de las dos rondas (1 = enero): marzo y agosto. El cambio se hace el primer domingo (semanas de Byte). */
export const MESES_RONDA = [3, 8] as const;

export type Incumplimiento = { ref: string; nombre: string; motivo: "tope" | "ancla" | "receta" };

/** El primer domingo de un mes (YYYY-MM-DD). */
export function primerDomingo(anio: number, mes: number): string {
  const d = new Date(Date.UTC(anio, mes - 1, 1, 12));
  d.setUTCDate(1 + ((7 - d.getUTCDay()) % 7));
  return d.toISOString().slice(0, 10);
}

/** La próxima ronda de precios desde hoy (incluye hoy). */
export function proximaRonda(hoy: string): string {
  const anio = Number(hoy.slice(0, 4));
  for (const a of [anio, anio + 1]) {
    for (const m of MESES_RONDA) {
      const f = primerDomingo(a, m);
      if (f >= hoy) return f;
    }
  }
  return primerDomingo(anio + 1, MESES_RONDA[0]);
}

/**
 * Qué precios del cuadro no cumplen la regla: suben más del tope, son anclas que suben aunque otros de su sección no
 * suben, o se arreglan con la receta (veredicto «costo») y aun así suben.
 */
export function revisarRegla(filas: FilaNuevaCarta[]): Incumplimiento[] {
  const out: Incumplimiento[] = [];
  const subenPorSeccion = new Map<string, number>();
  const puedenPorSeccion = new Map<string, number>();
  for (const f of filas) {
    if (riesgoDe(f.nombre) === "alto") continue;
    puedenPorSeccion.set(f.titulo, (puedenPorSeccion.get(f.titulo) ?? 0) + 1);
    if (f.cambia && f.nuevo > f.precio) subenPorSeccion.set(f.titulo, (subenPorSeccion.get(f.titulo) ?? 0) + 1);
  }
  for (const f of filas) {
    if (!f.cambia || f.nuevo <= f.precio) continue;
    if (f.subidaPct > TOPE_REGLA_PCT + 1e-9) out.push({ ref: f.ref, nombre: f.nombre, motivo: "tope" });
    else if (f.veredicto === "costo") out.push({ ref: f.ref, nombre: f.nombre, motivo: "receta" });
    else if (riesgoDe(f.nombre) === "alto" && (subenPorSeccion.get(f.titulo) ?? 0) < (puedenPorSeccion.get(f.titulo) ?? 0)) {
      out.push({ ref: f.ref, nombre: f.nombre, motivo: "ancla" });
    }
  }
  return out;
}
