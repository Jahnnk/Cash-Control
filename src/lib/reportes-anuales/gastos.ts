/**
 * Reportes anuales · hoja 3 (gastos) y hoja 4 (resultado mensual). Puro.
 *
 * Las filas son las MISMAS que leen las seis cifras (lib/seis-cifras-sql.ts), con la parte propia de los gastos
 * compartidos; y las devoluciones de otras sedes o personas van como filas negativas, porque el sistema las resta del
 * gasto. Así la hoja 4 se puede rehacer a mano desde la hoja 3.
 */

import { tipoDeCategoria } from "@/lib/reglas-gasto";
import { compensacionesDelMes, corteDelMes, revisarTipoDelMes, type DatosMesSede, type GastoMes } from "@/lib/seis-cifras-mes";
import { CATEGORIA_COMPRA_ATELIER, rubroDe, type CifrasSede } from "@/lib/seis-cifras";
import { esSueldoDeSocio } from "@/lib/sueldo-socios";
import { ddmm, r2, soles, sumar } from "./tipos";

export const SIN_CLASIFICAR = "Sin clasificar";
const PLANILLA = "PLANILLA";
const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

/** El débito «préstamo vehicular» del BCP de Atelier (desde oct-2026 «SUELDO JUANI & JAHNN») es sueldo, no préstamo. */
const esSueldoSociosAtelier = (concepto: string | null) => /PRESTAMOS?\s+VEHICULAR|SUELDO\s+(JUANI|JAHNN)\s*(&|Y)\s*(JUANI|JAHNN)/.test(sinTildes(concepto ?? ""));
/** La categoría en el reporte. No cambia el dato guardado. */
export const categoriaEnReporte = (businessId: number, categoria: string, concepto: string | null) =>
  businessId === 1 && esSueldoSociosAtelier(concepto) ? PLANILLA : categoria;

/** El importador guarda «CONCEPTO (PROVEEDOR) [COMPROBANTE]»: el proveedor es el último paréntesis. null = no se sabe. */
export function proveedorDe(concepto: string | null, importado: boolean): string | null {
  if (!importado || !concepto) return null;
  const m = /\(([^()]*)\)\s*$/.exec(concepto.replace(/(\s*\[[^\]]*\])+\s*$/, ""));
  const p = m?.[1].trim() ?? "";
  return p === "" || /^PROVEEDOR$/i.test(p) ? null : p;
}

/** Las filas de planilla llevan el nombre de cada trabajador: en el archivo va un texto general. */
export function descripcionSegura(categoria: string, concepto: string | null): string | null {
  if (categoria !== PLANILLA) return concepto;
  if (esSueldoSociosAtelier(concepto) || esSueldoDeSocio(categoria, concepto)) return "Sueldo de los socios";
  return "Pago de planilla (sin nombre, por privacidad)";
}

const MEDIO: Record<string, string> = {
  transferencia: "Transferencia", efectivo: "Efectivo", yape: "Yape", plin: "Plin", pos: "POS",
  socio: "Pagado por el socio", pendiente_atelier: "Pendiente con Atelier",
};

export type Partes = { atelier: number | null; fonavi: number | null; centro: number | null };
export type FilaGasto = {
  fecha: string; mes: string; businessId: number; categoria: string; descripcion: string | null; proveedor: string | null;
  /** Lo que le toca a la sede. Es la única columna que se suma. */
  monto: number;
  tipo: string; entra: boolean; motivo: string; medio: string;
  compartido: boolean; pagado: number | null; partes: Partes | null;
  devolucion: boolean;
  /** Después del último día que el sistema usa para medir el mes. */
  posterior: boolean;
};

const MOTIVO = {
  impuestos: "Impuestos", deudas: "Cuota de préstamo o tarjeta", inversion: "Inversión (equipos u obras)", noEsGasto: "No es gasto del negocio (ahorro, utilidades, préstamos entre sedes, devoluciones)",
} as const;

function clasificar(categoria: string): { tipo: string; entra: boolean; motivo: string } {
  const t = tipoDeCategoria(categoria);
  if (t === null || t === "Desconocido") return { tipo: SIN_CLASIFICAR, entra: false, motivo: "Sin clasificar: el sistema lo cuenta como gasto fijo hasta que se aclare" };
  const rubro = rubroDe(categoria);
  return rubro === "costos" || rubro === "gastos" ? { tipo: t, entra: true, motivo: "" } : { tipo: t, entra: false, motivo: MOTIVO[rubro] };
}

/** Por qué una fila queda fuera sin importar su categoría. */
function fueraPorFila(g: GastoMes, compensados: Set<string>, revisar: Set<string>): string | null {
  if (g.transferenciaInterna) return "Transferencia entre cuentas propias";
  if (g.prestamoSocio) return "Préstamo del socio";
  if (g.metodo === "pendiente_atelier") return "Copia de un gasto que ya figura en Atelier";
  if (compensados.has(g.id)) return "Gasto no ejecutado: la plata volvió el mismo mes";
  if (revisar.has(g.id)) return "Fila con el tipo cruzado en el Excel (por revisar)";
  return null;
}

export function filasGastos(d: DatosMesSede, partes: Map<string, Partes>): FilaGasto[] {
  const compensados = new Set(compensacionesDelMes(d).map((c) => c.gastoId));
  const revisar = new Set(revisarTipoDelMes(d).map((x) => x.id));
  const corte = corteDelMes(d);
  const gastos = d.gastos.map((g): FilaGasto => {
    const categoria = categoriaEnReporte(d.businessId, g.categoria, g.concepto);
    const c = clasificar(categoria);
    const fuera = fueraPorFila(g, compensados, revisar);
    const p = partes.get(g.id) ?? null;
    return {
      fecha: g.fecha, mes: d.mes, businessId: d.businessId, categoria, descripcion: descripcionSegura(categoria, g.concepto),
      proveedor: categoria === PLANILLA ? null : proveedorDe(g.concepto, g.importado), monto: r2(g.propio),
      // Un préstamo o una transferencia sin categoría propia no es un gasto «sin clasificar».
      tipo: fuera !== null && c.tipo === SIN_CLASIFICAR ? "No es gasto" : c.tipo, entra: fuera === null && c.entra, motivo: fuera ?? c.motivo, medio: MEDIO[g.metodo] ?? g.metodo,
      compartido: p !== null, pagado: p ? r2(g.monto) : null, partes: p, devolucion: false, posterior: corte === null || g.fecha > corte,
    };
  });
  const recuperos = corte ? d.recuperos[corte]?.recuperos ?? [] : [];
  const devueltos = recuperos.map((r): FilaGasto => {
    const c = clasificar(r.categoria);
    return {
      fecha: r.fecha, mes: d.mes, businessId: d.businessId, categoria: r.categoria, descripcion: descripcionSegura(r.categoria, r.nota),
      proveedor: null, monto: r2(-r.monto), tipo: c.tipo, entra: c.entra, motivo: c.motivo, medio: "", compartido: false, pagado: null, partes: null,
      devolucion: true, posterior: false,
    };
  });
  return [...gastos, ...devueltos].sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** EBITDA y su %: sin venta no hay porcentaje (nunca se divide entre cero). null = falta la venta. */
export function calcularEbitda(ventas: number | null, variables: number, fijos: number): { monto: number | null; pct: number | null } {
  if (ventas === null) return { monto: null, pct: null };
  const monto = r2(ventas - variables - fijos);
  return { monto, pct: ventas > 0 ? monto / ventas : null };
}

/** Lo que se transforma o se revende. Las cafeterías compran casi todo a Atelier. */
const COSTO_INSUMOS = ["INSUMOS", CATEGORIA_COMPRA_ATELIER];

export type FilaResultado = {
  mes: string; nombre: string; ventas: number | null; insumos: number | null; margenInsumos: number | null; margenSistema: number | null;
  planilla: number | null; otrosFijos: number | null; otrosVariables: number | null; sinClasificar: number | null;
  ebitda: number | null; ebitdaPct: number | null; fuera: number | null; impuestos: number | null; utilidad: number | null;
  sistema: number | null; diferencia: number | null; detalle: string;
  /** Compras de la sede a Atelier (para el grupo sin duplicar). */
  compraAtelier: number;
};

export function resultadoDeSede(p: {
  mes: string; nombre: string; /** Suma de la hoja 1; null = sin ventas. */ ventas: number | null; filas: FilaGasto[]; cifras: CifrasSede; /** EBITDA de la pantalla. */ sistema: number | null; terminado: boolean;
}): FilaResultado {
  const total = (f: (x: FilaGasto) => boolean) => sumar(p.filas.filter(f).map((x) => x.monto));
  const hay = p.filas.length > 0;
  const variables = total((x) => x.entra && x.tipo === "Variable");
  const fijos = total((x) => x.entra && x.tipo === "Fijo");
  const insumos = total((x) => x.entra && COSTO_INSUMOS.includes(x.categoria));
  const planilla = total((x) => x.entra && x.categoria === PLANILLA);
  const sinClasificar = total((x) => x.tipo === SIN_CLASIFICAR && x.motivo.startsWith(SIN_CLASIFICAR));
  const impuestos = total((x) => !x.entra && x.motivo === MOTIVO.impuestos);
  const fuera = r2(total(() => true) - variables - fijos - sinClasificar);
  // Con el mes a medias, la venta va por delante del gasto y el EBITDA saldría inflado: queda vacío y se dice por qué.
  const calcula = hay && p.ventas !== null && p.terminado;
  const e = calcula ? calcularEbitda(p.ventas, variables, fijos) : { monto: null, pct: null };
  const dif = e.monto !== null && p.sistema !== null ? r2(e.monto - p.sistema) : null;
  const detalle: string[] = [];
  if (!hay && p.ventas === null) detalle.push("Sin datos de este mes.");
  else if (!hay) detalle.push("Hay ventas, pero no hay gastos registrados.");
  else if (p.ventas === null) detalle.push("Hay gastos, pero no hay ventas registradas.");
  else if (!p.terminado) detalle.push(`Mes en curso: gastos hasta el ${p.cifras.corteExcel ? ddmm(p.cifras.corteExcel) : "—"}. Sin EBITDA hasta que cierre.`);
  if (calcula && p.sistema === null) detalle.push(`El sistema no muestra EBITDA: ${p.cifras.sinResultadoPorque ?? "faltan datos"}.`);
  if (dif !== null && Math.abs(dif) >= 0.01) {
    const ventasPost = p.cifras.ventasPosteriores;
    const gastosPost = total((x) => x.posterior && x.entra);
    const sinClasAntes = total((x) => x.tipo === SIN_CLASIFICAR && x.motivo.startsWith(SIN_CLASIFICAR) && !x.posterior);
    if (Math.abs(sinClasAntes) >= 0.01) detalle.push(`El sistema resta ${soles(sinClasAntes)} sin clasificar; aquí van aparte.`);
    if (ventasPost >= 0.01) detalle.push(`El sistema mide hasta el ${ddmm(p.cifras.corte!)}: deja fuera ${soles(ventasPost)} vendidos después.`);
    if (Math.abs(gastosPost) >= 0.01) detalle.push(`El sistema deja fuera ${soles(gastosPost)} gastados después del ${ddmm(p.cifras.corte!)}.`);
    const resto = r2(dif - sinClasAntes - ventasPost + gastosPost);
    if (Math.abs(resto) >= 0.01) detalle.push(`Sin explicar: ${soles(resto)}.`);
  }
  const si = (n: number) => (hay ? n : null);
  return {
    mes: p.mes, nombre: p.nombre, ventas: p.ventas, insumos: si(insumos),
    margenInsumos: calcula ? r2(p.ventas! - insumos) : null, margenSistema: calcula ? r2(p.ventas! - variables) : null,
    planilla: si(planilla), otrosFijos: si(r2(fijos - planilla)), otrosVariables: si(r2(variables - insumos)), sinClasificar: si(sinClasificar),
    ebitda: e.monto, ebitdaPct: e.pct, fuera: si(fuera), impuestos: si(impuestos),
    utilidad: e.monto !== null ? r2(e.monto - sinClasificar - impuestos) : null,
    sistema: p.sistema, diferencia: dif, detalle: detalle.join(" "),
    compraAtelier: total((x) => x.entra && x.categoria === CATEGORIA_COMPRA_ATELIER),
  };
}

/**
 * Las filas del grupo en un mes: «Suma de sedes» y «Grupo sin duplicar» (sin lo que Atelier le vende a las cafeterías,
 * restado de las ventas y de las compras, igual que cifrasDelGrupo).
 */
export function resultadoDelGrupo(mes: string, sedes: FilaResultado[], sistema: number | null): FilaResultado[] {
  const conAlgo = sedes.filter((s) => s.ventas !== null || s.insumos !== null);
  if (conAlgo.length === 0) return [];
  const faltan = sedes.filter((s) => !conAlgo.includes(s)).map((s) => s.nombre);
  const incompletas = conAlgo.filter((s) => s.ebitda === null).map((s) => s.nombre);
  const suma = (f: (s: FilaResultado) => number | null) => {
    const xs = conAlgo.map(f).filter((x): x is number => x !== null);
    return xs.length > 0 ? sumar(xs) : null;
  };
  // Un resultado del grupo con una sede a medias mezclaría ventas sin sus gastos.
  const siTodas = (f: (s: FilaResultado) => number | null) => (incompletas.length === 0 ? suma(f) : null);
  const ventas = suma((s) => s.ventas), ebitda = siTodas((s) => s.ebitda);
  const detalle = [
    faltan.length ? `Sin datos de ${faltan.join(" y ")}.` : "",
    incompletas.length ? `Sin EBITDA: falta el de ${incompletas.join(", ")}.` : "",
  ].filter(Boolean).join(" ");
  const base: FilaResultado = {
    mes, nombre: "Suma de sedes", ventas, insumos: suma((s) => s.insumos), margenInsumos: siTodas((s) => s.margenInsumos), margenSistema: siTodas((s) => s.margenSistema),
    planilla: suma((s) => s.planilla), otrosFijos: suma((s) => s.otrosFijos), otrosVariables: suma((s) => s.otrosVariables), sinClasificar: suma((s) => s.sinClasificar),
    ebitda, ebitdaPct: ebitda !== null && ventas ? ebitda / ventas : null, fuera: suma((s) => s.fuera), impuestos: suma((s) => s.impuestos), utilidad: siTodas((s) => s.utilidad),
    sistema, diferencia: ebitda !== null && sistema !== null ? r2(ebitda - sistema) : null, detalle, compraAtelier: sumar(conAlgo.map((s) => s.compraAtelier)),
  };
  // Sin la venta de Atelier no hay nada que quitar; y con el mes a medias faltan compras por cargar: se quitaría de menos.
  if (incompletas.length > 0 || !conAlgo.some((s) => s.nombre === "Atelier" && s.ventas !== null) || ventas === null || base.insumos === null) return [base];
  const interno = base.compraAtelier;
  const v = r2(ventas - interno);
  return [base, {
    ...base, nombre: "Grupo sin duplicar", ventas: v, insumos: r2(base.insumos - interno), ebitdaPct: ebitda !== null && v > 0 ? ebitda / v : null,
    detalle: [`Venta interna quitada: ${soles(interno)}.`, detalle].filter(Boolean).join(" "),
  }];
}
