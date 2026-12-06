/**
 * Las seis cifras del negocio · MOTOR (puro).
 *
 * Pedido de Jahnn (3-oct-2026): rediseñar el dashboard de Grupo con seis
 * conceptos y sus definiciones TAL CUAL:
 *
 *   · Ventas        — lo que facturaste en el período. El punto de partida,
 *                     no el resultado.
 *   · Costos        — lo que gastas directamente para producir o entregar lo
 *                     que vendes.
 *   · Gastos        — lo que pagas para que el negocio funcione,
 *                     independientemente de cuánto vendas.
 *   · Caja          — el movimiento real del efectivo: lo que entra y lo que
 *                     sale físicamente.
 *   · Margen        — qué porcentaje de cada venta te queda después de cubrir
 *                     los costos directos.
 *   · Ganancia real — lo que efectivamente te queda después de todos los
 *                     costos, gastos e impuestos.
 *
 * Cómo se traduce con las categorías de la lista única (reglas-gasto.ts):
 *
 *   Costos   = tipo Variable, menos IMPUESTOS: PRODUCTOS ATELIER, INSUMOS,
 *              PACKAGING, FLETES, DELIVERY COMPRAS, DELIVERY CLIENTES, SS BANCARIOS (suben y bajan con
 *              la venta).
 *   Gastos   = tipo Fijo (planilla, alquiler, servicios…) + lo Desconocido
 *              (POR ACLARAR cuenta como fijo, igual que en el punto de
 *              equilibrio: dejarlo fuera haría ver la ganancia mejor de lo
 *              que es).
 *   Impuestos = IMPUESTOS (el IR de la MYPE es un % de la venta).
 *   Margen   = (Ventas − Costos) ÷ Ventas.
 *   Ganancia real = Ventas − Costos − Gastos − Impuestos.
 *
 * Quedan FUERA de la ganancia —pero sí salen de la caja— las cuotas de
 * deuda, las inversiones (equipos y remodelación) y lo que no es gasto del
 * negocio (ahorro, utilidades a socios, préstamos entre sedes, devoluciones):
 * se muestran aparte para poder conciliar la ganancia con la caja.
 *
 * Todo se calcula HASTA EL MISMO DÍA (el último con Excel): comparar ventas
 * de hoy con gastos de hace una semana inflaría la ganancia.
 *
 * Y no se muestra resultado (margen, ganancia) cuando todavía no tiene
 * sentido: sin gastos cargados, o con el mes recién empezado (antes del
 * día 10 casi no hay planilla ni alquiler pagados y la ganancia saldría
 * cerca de 100%). Se dice por qué en vez de mostrar un número engañoso.
 */

/** Antes de este día del mes, sin Excel completo, la ganancia no se muestra. */
export const DIA_MINIMO_RESULTADO = 10;

import { tipoDeCategoria } from "./reglas-gasto";
import { esSueldoDeSocio } from "./sueldo-socios";

export type FilaCifras = {
  categoria: string; /** La parte de la sede (en un compartido, sin la de otras). */ propio: number; /** Lo que salió. */ monto: number;
  /** El concepto, para reconocer el sueldo de los socios dentro de PLANILLA. */ concepto?: string | null;
  /**
   * Gasto real que pagó el socio de su bolsillo (método «socio»): cuenta como gasto pero NO salió de la cuenta
   * (Atelier abr–jul 2026: alquiler de abril S/2,700, insumos de mayo…). Una sola fuente, 16-oct-2026.
   */
  pagadoPorSocio?: boolean;
};

/** `ahorro` y `reparto` son partes de `noEsGasto` (fondos mutuos; utilidades a socios): se muestran aparte en Caja. */
export type FueraDeLaGanancia = {
  deudas: number; inversion: number; noEsGasto: number; otrasSedes: number; ahorro: number; reparto: number;
  /** Lo que volvió del ahorro (rescate de fondos mutuos): entró a la caja pero no es venta. */ rescate: number;
  /** Gastos que pagó el socio de su bolsillo: están en el gasto, no en lo que salió (la conciliación los suma aparte). */
  pagadoPorSocio: number;
  /** Gastos no ejecutados / a rendir que volvieron el mismo mes (lib/gastos-compensados.ts): salieron, pero no son gasto. */
  compensado?: number;
  /** Filas con el tipo y la columna cruzados (lib/revisar-tipo.ts): salieron según el Excel, fuera hasta que se corrijan. */
  revisarTipo?: number;
};

/** Lo que entró a la cuenta sin ser venta ni ingreso de la operación. */
export type IngresosFuera = {
  devolucionesSedes: number; prestamos: number; rescates: number; otros: number;
  /** Devoluciones de personas por un gasto (restan del gasto, no son ingreso): lib/recuperos-entre-sedes.ts. */
  devolucionesGastos: number;
  /** Devoluciones de gastos no ejecutados / a rendir: se compensan con su gasto (lib/gastos-compensados.ts). */
  compensados?: number;
  /** Ingresos con el tipo y la columna cruzados (lib/revisar-tipo.ts): fuera hasta que se corrijan. */
  revisarTipo?: number;
};

/** De dónde vino lo que entró a la cuenta (todo lo del Excel, sin dobles): suma exactamente `entro`. */
export type EntroPor = { ventas: number; devolucionesSedes: number; prestamos: number; rescates: number; otros: number };

/**
 * La caja del mes en tres partes (Dashboard → tablero principal, 6-dic-2026). Entró y salió suman exactamente `entro` y `salio`:
 *   · operacion       — cobros y pagos del negocio (ventas, insumos, planilla, gastos compartidos y sus devoluciones…).
 *   · financiamiento  — préstamos recibidos o dados (bancos, familia, entre sedes) y sus cuotas.
 *   · ahorroInversion — fondos mutuos (depósitos y rescates), equipos, obras y utilidades a socios.
 */
export type ParteCaja = { entro: number; salio: number };
export type PartesCaja = { operacion: ParteCaja; financiamiento: ParteCaja; ahorroInversion: ParteCaja };

export type CifrasSede = {
  businessId: number;
  sede: string;
  mes: string;
  /**
   * Último día incluido en ventas, costos y gastos: el último que tiene LAS DOS cosas, venta de Byte y
   * Excel (corteComun). null = sin Excel del mes.
   */
  corte: string | null;
  /** Hasta dónde llega el Excel. Si es posterior a `corte`, faltan ventas de Byte de esos días. */
  corteExcel: string | null;
  /**
   * Las mismas cifras cortadas en el último día del EXCEL (no en el común). Solo existe cuando los dos
   * cortes difieren; la franja «Resultado del mes · según el Excel» la usa para cuadrar con Kelly al día.
   */
  segunExcel?: CifrasSede;
  /** El Excel llega hasta fin de mes (±2 días): la ganancia es la del mes, no provisional. */
  mesCompleto: boolean;
  /** Hay base para mostrar margen y ganancia (gastos cargados y mes con algo de avance). */
  conResultado: boolean;
  /** Por qué no hay resultado, dicho para la pantalla (null si lo hay). */
  sinResultadoPorque: string | null;
  ventas: number | null;
  /** Ventas que Byte ya trae después del corte (para decirlo, no para sumarlo). */
  ventasPosteriores: number;
  costos: number;
  gastos: number;
  /** De los gastos, lo que es PLANILLA (la regla 33-33-33 le pone tope de 25% de la venta). */
  planilla: number;
  /** De la planilla, el sueldo de los socios (Profit First: se muestra aparte, no se camufla). */
  sueldoSocios: number;
  impuestos: number;
  /** (Ventas − Costos) ÷ Ventas, en %. */
  margenPct: number | null;
  /** Ventas − Costos − Gastos − Impuestos. null si falta la venta o el Excel. */
  ganancia: number | null;
  gananciaPct: number | null;
  /**
   * Punto de equilibrio (24-oct-2026, uno solo en toda la app): Gastos ÷ (1 − Costos ÷ Ventas), con estas mismas
   * cifras. null sin resultado o si los costos se comen toda la venta. La fórmula del coach es otra cosa: el «Piso
   * del mes (coach)» de lib/equilibrio.ts.
   */
  puntoEquilibrio: number | null;
  caja: { entro: number; salio: number; flujo: number; entroPor?: EntroPor; partes?: PartesCaja };
  /**
   * Lo que se COBRÓ de las ventas: ingresos operativos del Excel hasta el corte
   * (sin préstamos, rescates ni reembolsos). Es la barra del medio de
   * "De la venta a la ganancia"; null si la sede no tiene Excel del mes.
   */
  cobrado: number | null;
  /**
   * Lo que entró POR VENTAS: solo las filas que Kelly marca con Grupo «Ventas» (el importador las
   * guarda con is_byte_sale). Decisión de Jahnn tras hablar con Kelly (16-oct-2026): Ing&Gtos es la
   * radiografía de la cuenta, con todo lo que entra; para «Ingresado» solo cuentan las ventas.
   * null = el mes no tiene filas marcadas (ej. Atelier jun–jul, antes del Excel): se usa `cobrado`.
   */
  ingresadoVentas: number | null;
  /** Lo demás que entró de la operación y no es venta (cobrado − ingresadoVentas); null si no se puede separar. */
  otrosIngresos: number | null;
  fuera: FueraDeLaGanancia;
  /** Lo que esta sede le compró a Atelier (para netear el consolidado). */
  compraAtelier: number;
  /**
   * Lo que otras sedes le DEVOLVIERON por gastos que esta sede pagó enteros (sueldo de Luana, aceite…):
   * ya está restado de costos y gastos (lib/recuperos-entre-sedes.ts). 0 = nada.
   */
  recuperado: number;
  /** Lo que ENTRÓ y no es de la operación, hasta el corte (para la conciliación del mes). */
  ingresosFuera: IngresosFuera;
  /**
   * Todas las categorías con su rubro y lo que le tocó a la sede (ya con las devoluciones restadas): el
   * detalle del estado de resultados (Fase 2, 16-oct-2026).
   */
  porCategoria: { categoria: string; rubro: Rubro; monto: number }[];
  /** El corte salió del Excel (false = mes llenado a mano en el sistema, como Atelier abr–jul 2026). */
  fuenteExcel: boolean;
  /** Las categorías que más pesan en cada rubro. */
  topCostos: { categoria: string; monto: number }[];
  topGastos: { categoria: string; monto: number }[];
  /**
   * Gasto extraordinario (22-oct-2026): reparaciones grandes de un solo pago (ver esGastoExtraordinario). YA está dentro
   * de los gastos y de la ganancia; solo se dice aparte para ver la operación de un mes normal. total 0 = nada.
   */
  extraordinario: { total: number; movimientos: { concepto: string; monto: number }[] };
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;

export const CATEGORIA_IMPUESTOS = "IMPUESTOS";
export const CATEGORIA_COMPRA_ATELIER = "PRODUCTOS ATELIER";

/**
 * Gasto extraordinario (decisión de Jahnn, 22-oct-2026): un pago de MANTENIMIENTO de S/1,000 o más (una reparación grande,
 * como el abatidor y la refrigeradora de Atelier en setiembre: S/6,300). Sigue siendo GASTO —una reparación deja el equipo
 * como estaba; comprar o mejorar un equipo es inversión (categoría EQUIPOS)— y la ganancia no cambia: solo se muestra aparte.
 * Abril–octubre 2026: solo esos 3 pagos pasan el corte; lo siguiente era un pago de S/911.
 */
export const GASTO_EXTRAORDINARIO_MINIMO = 1000;
export function esGastoExtraordinario(categoria: string, monto: number): boolean {
  return categoria.trim().toUpperCase() === "MANTENIMIENTO" && monto >= GASTO_EXTRAORDINARIO_MINIMO;
}

/** En qué rubro cae una categoría. */
export type Rubro = "costos" | "gastos" | "impuestos" | "deudas" | "inversion" | "noEsGasto";

/** El punto de equilibrio: fijos ÷ (1 − variables ÷ ventas). null si no hay venta o el margen no es positivo. */
export function puntoDeEquilibrio(fijos: number, variables: number, ventas: number | null): number | null {
  if (ventas === null || ventas <= 0) return null;
  const margen = 1 - variables / ventas;
  return margen > 0 ? r2(fijos / margen) : null;
}

export function rubroDe(categoria: string): Rubro {
  if (categoria === CATEGORIA_IMPUESTOS) return "impuestos";
  const t = tipoDeCategoria(categoria);
  if (t === "Variable") return "costos";
  if (t === "Financiamiento") return "deudas";
  if (t === "Inversión") return "inversion";
  if (t === "No es gasto") return "noEsGasto";
  // Fijo, Desconocido y lo que no está en la lista (nadie lo clasificó): cuenta como gasto.
  return "gastos";
}

const top = (m: Map<string, number>, n = 3) =>
  [...m.entries()].map(([categoria, monto]) => ({ categoria, monto: r2(monto) })).sort((a, b) => b.monto - a.monto).slice(0, n);

/**
 * El día hasta el que se mide el mes: el último que tiene venta de Byte Y Excel.
 *
 * Jahnn (16-oct-2026): el Excel de Atelier llegaba al 13/10 y el último reporte de Byte al 12/10; la
 * ganancia restaba los gastos del 13 sin sumar su venta (S/2,523.92) y salía S/802 en vez de ~S/3,300.
 * Cortando en el mismo día nunca se mezcla un día con gastos y sin venta, aunque alguien se atrase
 * en subir un reporte. Si una sede cierra un día (domingo sin venta), sus gastos de ese día entran
 * apenas haya una venta posterior.
 */
export function corteComun(corteExcel: string | null, ultimaVenta: string | null): string | null {
  if (corteExcel === null) return null;
  if (ultimaVenta === null) return corteExcel;
  return ultimaVenta < corteExcel ? ultimaVenta : corteExcel;
}

export function cifrasDeSede(input: {
  businessId: number;
  sede: string;
  mes: string;
  /** Último día del mes (YYYY-MM-DD). */
  finDeMes: string;
  corte: string | null;
  /** Último día del Excel (por defecto, el mismo `corte`). */
  corteExcel?: string | null;
  filas: FilaCifras[];
  ventas: number | null;
  ventasPosteriores?: number;
  caja: { entro: number; salio: number; rescate?: number; entroPor?: EntroPor; partes?: PartesCaja };
  /** Ingresos operativos del Excel hasta el corte; null = sin Excel. */
  cobrado?: number | null;
  /** Ingresos con Grupo «Ventas» hasta el corte; null = sin filas marcadas. */
  ingresadoVentas?: number | null;
  /** Gastos no ejecutados compensados y filas REVISAR TIPO (ya fuera de `filas`): solo para mostrarlos aparte. */
  compensado?: number;
  revisarTipo?: number;
  /** Devoluciones de otras sedes que se restan del gasto, con su categoría. */
  recuperos?: { categoria: string; monto: number; concepto?: string }[];
  /** false = el mes se llenó a mano (sin Excel). Por defecto true. */
  fuenteExcel?: boolean;
  ingresosFuera?: IngresosFuera;
}): CifrasSede {
  const sumas: Record<Rubro, number> = { costos: 0, gastos: 0, impuestos: 0, deudas: 0, inversion: 0, noEsGasto: 0 };
  const porCostos = new Map<string, number>();
  const porGastos = new Map<string, number>();
  let otrasSedes = 0;
  let compraAtelier = 0;
  let planilla = 0;
  let sueldoSocios = 0;
  let ahorro = 0;
  let reparto = 0;
  let pagadoPorSocio = 0;
  const porCategoria = new Map<string, number>();
  const extraordinarios: { concepto: string; monto: number }[] = [];
  // Lo que otra sede devolvió resta en su categoría, como una fila negativa (no toca «otras sedes»).
  const recuperos = input.recuperos ?? [];
  const filas: FilaCifras[] = [...input.filas, ...recuperos.map((r) => ({ categoria: r.categoria, concepto: r.concepto ?? null, monto: -r.monto, propio: -r.monto }))];
  for (const f of filas) {
    const rubro = rubroDe(f.categoria);
    sumas[rubro] += f.propio;
    porCategoria.set(f.categoria, (porCategoria.get(f.categoria) ?? 0) + f.propio);
    if (f.categoria === "PLANILLA") planilla += f.propio;
    if (esSueldoDeSocio(f.categoria, f.concepto)) sueldoSocios += f.propio;
    if (f.categoria === "AHORRO") ahorro += f.propio;
    if (f.categoria === "UTILIDADES A SOCIOS") reparto += f.propio;
    if (f.pagadoPorSocio) pagadoPorSocio += f.propio;
    else otrasSedes += f.monto - f.propio;
    if (rubro === "costos") porCostos.set(f.categoria, (porCostos.get(f.categoria) ?? 0) + f.propio);
    if (rubro === "gastos") porGastos.set(f.categoria, (porGastos.get(f.categoria) ?? 0) + f.propio);
    if (f.categoria === CATEGORIA_COMPRA_ATELIER) compraAtelier += f.propio;
    if (rubro === "gastos" && esGastoExtraordinario(f.categoria, f.propio)) extraordinarios.push({ concepto: (f.concepto ?? f.categoria).trim(), monto: r2(f.propio) });
  }
  const { ventas, corte } = input;
  const costos = r2(sumas.costos), gastos = r2(sumas.gastos), impuestos = r2(sumas.impuestos);
  // Mes completo: el Excel llega hasta fin de mes con 2 días de tolerancia (la planilla se paga el 30 o 31).
  const mesCompleto = corte !== null && Date.parse(`${input.finDeMes}T12:00:00Z`) - Date.parse(`${corte}T12:00:00Z`) <= 2 * 86_400_000;
  let sinResultadoPorque: string | null = null;
  if (corte === null) sinResultadoPorque = "Sin Excel de este mes";
  else if (ventas === null || ventas <= 0) sinResultadoPorque = "Sin ventas cargadas";
  else if (costos + gastos + impuestos <= 0) sinResultadoPorque = "Sin gastos cargados";
  else if (!mesCompleto && Number(corte.slice(8, 10)) < DIA_MINIMO_RESULTADO) sinResultadoPorque = "El mes recién empieza";
  const hayResultado = sinResultadoPorque === null;
  const ganancia = hayResultado ? r2(ventas! - costos - gastos - impuestos) : null;
  return {
    businessId: input.businessId, sede: input.sede, mes: input.mes, corte, corteExcel: input.corteExcel === undefined ? corte : input.corteExcel, mesCompleto,
    conResultado: hayResultado, sinResultadoPorque,
    ventas: ventas !== null ? r2(ventas) : null,
    ventasPosteriores: r2(input.ventasPosteriores ?? 0),
    costos, gastos, planilla: r2(planilla), sueldoSocios: r2(sueldoSocios), impuestos,
    margenPct: hayResultado ? r1(((ventas! - costos) / ventas!) * 100) : null,
    ganancia,
    gananciaPct: hayResultado && ganancia !== null ? r1((ganancia / ventas!) * 100) : null,
    puntoEquilibrio: hayResultado ? puntoDeEquilibrio(gastos, costos, ventas) : null,
    caja: { entro: r2(input.caja.entro), salio: r2(input.caja.salio), flujo: r2(input.caja.entro - input.caja.salio), ...(input.caja.entroPor ? { entroPor: input.caja.entroPor } : {}), ...(input.caja.partes ? { partes: input.caja.partes } : {}) },
    cobrado: input.cobrado === null || input.cobrado === undefined ? null : r2(input.cobrado),
    ingresadoVentas: input.ingresadoVentas == null ? null : r2(input.ingresadoVentas),
    otrosIngresos: input.ingresadoVentas == null || input.cobrado == null ? null : r2(Math.max(input.cobrado - input.ingresadoVentas, 0)),
    fuera: { deudas: r2(sumas.deudas), inversion: r2(sumas.inversion), noEsGasto: r2(sumas.noEsGasto), otrasSedes: r2(otrasSedes), ahorro: r2(ahorro), reparto: r2(reparto), rescate: r2(input.caja.rescate ?? 0), pagadoPorSocio: r2(pagadoPorSocio),
      compensado: r2(input.compensado ?? 0), revisarTipo: r2(input.revisarTipo ?? 0) },
    compraAtelier: r2(compraAtelier),
    recuperado: r2(recuperos.reduce((t, r) => t + r.monto, 0)),
    ingresosFuera: input.ingresosFuera ?? { devolucionesSedes: 0, prestamos: 0, rescates: 0, otros: 0, devolucionesGastos: 0 },
    topCostos: top(porCostos), topGastos: top(porGastos),
    extraordinario: { total: r2(extraordinarios.reduce((t, x) => t + x.monto, 0)), movimientos: extraordinarios },
    porCategoria: [...porCategoria.entries()].map(([categoria, monto]) => ({ categoria, rubro: rubroDe(categoria), monto: r2(monto) }))
      .filter((c) => Math.abs(c.monto) >= 0.01).sort((a, b) => b.monto - a.monto),
    fuenteExcel: input.fuenteExcel ?? true,
  };
}

export type CifrasGrupo = {
  ventas: number | null;
  /** Las ventas sobre las que se mide el resultado (sedes con resultado, sin lo que Atelier vende a las cafeterías). */
  ventasResultado: number | null;
  costos: number;
  gastos: number;
  planilla: number;
  sueldoSocios: number;
  impuestos: number;
  margenPct: number | null;
  ganancia: number | null;
  gananciaPct: number | null;
  /** Gastos ÷ (1 − Costos ÷ Ventas) con las cifras del grupo (puntoDeEquilibrio). */
  puntoEquilibrio: number | null;
  caja: { entro: number; salio: number; flujo: number; entroPor?: EntroPor; partes?: PartesCaja };
  fuera: FueraDeLaGanancia;
  /** Lo que Atelier le vendió a las cafeterías: se descontó una vez de ventas y de costos. */
  ventasInternas: number;
  /** Algún corte (o el Excel) no llega a fin de mes: la ganancia es provisional. */
  provisional: boolean;
  /** Sedes que no entran al resultado del grupo, con la razón. */
  sinResultado: { sede: string; porque: string }[];
  /** Gasto extraordinario de las sedes que entran al resultado (ya está dentro de la ganancia). */
  extraordinario: number;
};

/**
 * El consolidado del grupo. Lo que Atelier le vende a Fonavi y Centro se
 * cuenta UNA vez (lib/ventas-internas-grupo.ts): sale de las ventas de
 * Atelier y de los costos de las cafeterías. La ganancia no cambia; el
 * margen sí (con la venta interna, el margen del grupo se veía menor).
 */
export function cifrasDelGrupo(sedes: CifrasSede[]): CifrasGrupo {
  const conResultado = sedes.filter((s) => s.conResultado);
  const sinResultado = sedes.filter((s) => !s.conResultado).map((s) => ({ sede: s.sede, porque: s.sinResultadoPorque ?? "" }));
  const sum = (f: (s: CifrasSede) => number) => sedes.reduce((t, s) => t + f(s), 0);
  // Ventas del grupo: lo que Atelier le vende a las cafeterías se cuenta una vez.
  const atelierVende = sedes.some((s) => s.businessId === 1 && s.ventas !== null);
  const comprasCafeterias = (lista: CifrasSede[]) => lista.filter((s) => s.businessId !== 1).reduce((t, s) => t + s.compraAtelier, 0);
  const internoVentas = atelierVende ? comprasCafeterias(sedes) : 0;
  const ventas = sedes.some((s) => s.ventas !== null) ? r2(sum((s) => s.ventas ?? 0) - internoVentas) : null;
  // El resultado solo suma las sedes con base para tenerlo (gastos cargados, mes con avance).
  const interno = conResultado.some((s) => s.businessId === 1) ? comprasCafeterias(conResultado) : 0;
  const vRes = conResultado.reduce((t, s) => t + (s.ventas ?? 0), 0) - interno;
  const costos = r2(conResultado.reduce((t, s) => t + s.costos, 0) - interno);
  const gastos = r2(conResultado.reduce((t, s) => t + s.gastos, 0));
  const planilla = r2(conResultado.reduce((t, s) => t + s.planilla, 0));
  const sueldoSocios = r2(conResultado.reduce((t, s) => t + s.sueldoSocios, 0));
  const impuestos = r2(conResultado.reduce((t, s) => t + s.impuestos, 0));
  const hayResultado = conResultado.length > 0 && vRes > 0;
  const ganancia = hayResultado ? r2(vRes - costos - gastos - impuestos) : null;
  const entro = sum((s) => s.caja.entro), salio = sum((s) => s.caja.salio);
  return {
    ventas, ventasResultado: hayResultado ? r2(vRes) : null, costos, gastos, planilla, sueldoSocios, impuestos,
    margenPct: hayResultado ? r1(((vRes - costos) / vRes) * 100) : null,
    ganancia,
    gananciaPct: hayResultado && ganancia !== null ? r1((ganancia / vRes) * 100) : null,
    puntoEquilibrio: hayResultado ? puntoDeEquilibrio(gastos, costos, vRes) : null,
    caja: {
      entro: r2(entro), salio: r2(salio), flujo: r2(entro - salio),
      // El desglose del grupo solo existe si todas las sedes lo traen.
      ...(sedes.length > 0 && sedes.every((x) => x.caja.entroPor) ? { entroPor: sumarEntroPor(sedes.map((x) => x.caja.entroPor!)) } : {}),
      // Los préstamos entre sedes salen de una y entran a otra: en la suma del grupo se cancelan solos.
      ...(sedes.length > 0 && sedes.every((x) => x.caja.partes) ? { partes: sumarPartes(sedes.map((x) => x.caja.partes!)) } : {}),
    },
    fuera: {
      deudas: r2(sum((s) => s.fuera.deudas)), inversion: r2(sum((s) => s.fuera.inversion)),
      noEsGasto: r2(sum((s) => s.fuera.noEsGasto)), otrasSedes: r2(sum((s) => s.fuera.otrasSedes)),
      ahorro: r2(sum((s) => s.fuera.ahorro)), reparto: r2(sum((s) => s.fuera.reparto)), rescate: r2(sum((s) => s.fuera.rescate)),
      pagadoPorSocio: r2(sum((s) => s.fuera.pagadoPorSocio ?? 0)),
      compensado: r2(sum((s) => s.fuera.compensado ?? 0)), revisarTipo: r2(sum((s) => s.fuera.revisarTipo ?? 0)),
    },
    ventasInternas: r2(internoVentas),
    provisional: conResultado.some((s) => !s.mesCompleto),
    sinResultado,
    extraordinario: r2(conResultado.reduce((t, s) => t + (s.extraordinario?.total ?? 0), 0)),
  };
}

export function sumarPartes(lista: PartesCaja[]): PartesCaja {
  const parte = (k: keyof PartesCaja): ParteCaja => ({ entro: r2(lista.reduce((t, p) => t + p[k].entro, 0)), salio: r2(lista.reduce((t, p) => t + p[k].salio, 0)) });
  return { operacion: parte("operacion"), financiamiento: parte("financiamiento"), ahorroInversion: parte("ahorroInversion") };
}

const CLAVES_ENTRO: (keyof EntroPor)[] = ["ventas", "devolucionesSedes", "prestamos", "rescates", "otros"];
/** Suma el desglose de lo que entró de varias sedes. */
export function sumarEntroPor(xs: EntroPor[]): EntroPor {
  const out = { ventas: 0, devolucionesSedes: 0, prestamos: 0, rescates: 0, otros: 0 };
  for (const x of xs) for (const k of CLAVES_ENTRO) out[k] = r2(out[k] + x[k]);
  return out;
}
