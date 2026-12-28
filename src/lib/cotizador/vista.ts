/**
 * Cotizador de grupos · QUÉ SALE DEL SERVIDOR (puro).
 *
 * La administradora recibe un objeto armado campo por campo (lista blanca). `interno` —costos, ganancia, margen— solo
 * se agrega si la sesión puede ver costos. Nunca se manda «todo» para que la pantalla lo esconda.
 */

import { estadoEfectivo, motivoNoExportable, sedePorId, type EstadoGuardado, type Estado } from "./reglas";
import { listaCocina, quedaReal, textoDescuento, type Elecciones, type Interno, type Resultado } from "./calculo";
import { lineasCargo, sumarSoles, totalCargos, type Cargo, type LineaCargo } from "./cargos";
import { desglosar } from "./desglose";
import { mensajeCotizacion } from "./mensaje";
import { textoTasa } from "@/lib/tasa-impuesto";

export type PartePublica = { nombre: string; unidades: number; texto: string; opciones: { ref: string; nombre: string; precio: number }[] };
export type InsumoViejo = { nombre: string; fecha: string };

/** Lo que se congela en la columna `interno`. */
export type InternoGuardado = {
  margenMinimo: number;
  costos: Record<string, number | null>;
  resultado: Interno | null;
  viejos: InsumoViejo[];
  /** Beneficio de colaborador (28-dic-2026). Va aquí para no cambiar la tabla; NO es secreto: la vista lo entrega a todos. */
  colaborador?: Colaborador | null;
  /** Packaging, delivery y servicio (28-dic-2026). Ya están sumados en `total`. Tampoco son secretos. */
  cargos?: Cargo[];
};
/** A quién se le dio y con qué % (congelado al guardar). null = se le puso otro precio a mano. */
export type Colaborador = { nombre: string; porcentaje: number | null };

export type FilaCotizacion = {
  id: string; numero: string; businessId: number; cliente: string; contacto: string | null; fechaEvento: string; hora: string | null;
  personas: number; partes: PartePublica[]; regularMin: number; regularMax: number; descuentoMax: number; descuentoTexto: string;
  sugerido: number; minimo: number | null; precio: number; total: number; tasa: number; avisos: string[]; interno: InternoGuardado;
  estado: EstadoGuardado; aprobacion: "aprobada" | "no_aprobada" | null; solicitudNota: string | null; respuestaNota: string | null;
  emitidaEl: string; validaHasta: string; condiciones: string[]; elecciones: Elecciones | null; version: number; creadoPor: string;
};

export type InternoVista = Interno & { costoReal: number | null; quedaReal: number | null; margenReal: number | null };
export type DetalleInterno = {
  margenMinimo: number;
  resultado: InternoVista | null;
  costos: { nombre: string; costo: number | null }[];
  viejos: InsumoViejo[];
};

export type VistaCotizacion = {
  id: string; numero: string; sede: string; sedeNombre: string; cliente: string; contacto: string | null; fechaEvento: string; hora: string | null;
  personas: number; partes: PartePublica[]; regularMin: number; regularMax: number; descuentoTexto: string;
  sugerido: number; minimo: number | null; precio: number; total: number; impuesto: string; avisos: string[];
  estado: Estado; aprobacion: "aprobada" | "no_aprobada" | null; solicitudNota: string | null; respuestaNota: string | null;
  emitidaEl: string; validaHasta: string; elecciones: Elecciones | null; cocina: { nombre: string; cantidad: number }[] | null;
  /** null mientras no se pueda enviar (y `noExportable` dice por qué). */
  mensaje: string | null;
  /** El mismo mensaje con el precio de cada producto, para quien lo pida. */
  mensajeDetallado: string | null;
  noExportable: string | null;
  colaborador: Colaborador | null;
  cargos: Cargo[];
  lineasCargos: LineaCargo[];
  totalCombo: number;
  version: number; creadoPor: string;
  interno?: DetalleInterno;
};

export function vistaCotizacion(f: FilaCotizacion, hoy: string, verCostos: boolean): VistaCotizacion {
  const sede = sedePorId(f.businessId)!;
  const col = f.interno.colaborador ? { nombre: f.interno.colaborador.nombre, porcentaje: f.interno.colaborador.porcentaje } : null;
  const noExportable = motivoNoExportable({ estado: f.estado, precio: f.precio, sugerido: f.sugerido, minimo: f.minimo, aprobada: f.aprobacion === "aprobada", colaborador: !!col, validaHasta: f.validaHasta }, hoy);
  const texto = { precio: f.precio, total: f.total, lineas: f.partes.map((p) => p.texto), eligen: f.partes.some((p) => p.opciones.length > 1), hora: f.hora, beneficio: col, cargos: lineasCargo(f.interno.cargos, f.personas) };
  const v: VistaCotizacion = {
    id: f.id, numero: f.numero, sede: sede.code, sedeNombre: sede.nombre, cliente: f.cliente, contacto: f.contacto,
    fechaEvento: f.fechaEvento, hora: f.hora, personas: f.personas,
    partes: f.partes.map((p) => ({ nombre: p.nombre, unidades: p.unidades, texto: p.texto, opciones: p.opciones.map((o) => ({ ref: o.ref, nombre: o.nombre, precio: o.precio })) })),
    regularMin: f.regularMin, regularMax: f.regularMax, descuentoTexto: f.descuentoTexto, sugerido: f.sugerido, minimo: f.minimo,
    precio: f.precio, total: f.total, impuesto: textoTasa(f.tasa), avisos: f.avisos.map(String),
    estado: estadoEfectivo(f, hoy), aprobacion: f.aprobacion, solicitudNota: f.solicitudNota, respuestaNota: f.respuestaNota,
    emitidaEl: f.emitidaEl, validaHasta: f.validaHasta, elecciones: f.elecciones,
    cocina: f.elecciones ? listaCocina(f.partes, f.elecciones).map((l) => ({ nombre: l.nombre, cantidad: l.cantidad })) : null,
    mensaje: noExportable ? null : mensajeCotizacion(texto),
    mensajeDetallado: noExportable ? null : mensajeCotizacion({ ...texto, detalle: desglosar(f.partes, f.precio, f.personas) }),
    noExportable, colaborador: col, cargos: f.interno.cargos ?? [], lineasCargos: texto.cargos, totalCombo: sumarSoles(f.total, -totalCargos(f.interno.cargos, f.personas)), version: f.version, creadoPor: f.creadoPor,
  };
  if (!verCostos) return v;
  const real = f.elecciones ? quedaReal(f.partes, f.elecciones, f.interno.costos, sumarSoles(f.total, -totalCargos(f.interno.cargos, f.personas)), f.tasa) : null;
  const vistos = new Set<string>();
  v.interno = {
    margenMinimo: f.interno.margenMinimo, viejos: f.interno.viejos,
    resultado: f.interno.resultado ? { ...f.interno.resultado, costoReal: real?.costo ?? null, quedaReal: real?.queda ?? null, margenReal: real?.margen ?? null } : null,
    costos: f.partes.flatMap((p) => p.opciones).filter((o) => !vistos.has(o.ref) && !!vistos.add(o.ref)).map((o) => ({ nombre: o.nombre, costo: f.interno.costos[o.ref] ?? null })),
  };
  return v;
}

/** «20% por colaborador», o el texto de siempre. */
export const textoDescuentoDe = (r: Resultado, c: Colaborador | null | undefined) => (c ? `${c.porcentaje ?? r.descuentoAplicado}% por colaborador` : textoDescuento(r));

export type VistaCalculo = {
  combinaciones: number; regularMin: number; regularMax: number; sugerido: number; minimo: number | null; precio: number; total: number;
  descuentoTexto: string; avisos: string[];
  /** Sin los cargos: precio × personas. `total` ya los suma. */
  totalCombo: number;
  lineasCargos: LineaCargo[];
  /** El precio con el beneficio, si se marcó y sirve de algo: para volver a él después de escribir otro. */
  precioColaborador?: number | null;
  /** El precio está por debajo del sugerido, falta un costo, o lleva el beneficio de colaborador. */
  necesitaAprobacion: boolean;
  interno?: DetalleInterno;
};

export function vistaCalculo(r: Resultado, avisos: string[], interno: InternoGuardado, nombres: Map<string, string>, verCostos: boolean, personas: number): VistaCalculo {
  const v: VistaCalculo = {
    combinaciones: r.combinaciones, regularMin: r.regularMin, regularMax: r.regularMax, sugerido: r.sugerido, minimo: r.minimo,
    precio: r.precio, total: sumarSoles(r.total, totalCargos(interno.cargos, personas)), descuentoTexto: textoDescuentoDe(r, interno.colaborador), avisos,
    totalCombo: r.total, lineasCargos: lineasCargo(interno.cargos, personas),
    necesitaAprobacion: !!interno.colaborador || r.minimo === null || r.precio < r.sugerido,
  };
  if (!verCostos) return v;
  v.interno = {
    margenMinimo: interno.margenMinimo, viejos: interno.viejos,
    resultado: interno.resultado ? { ...interno.resultado, costoReal: null, quedaReal: null, margenReal: null } : null,
    costos: Object.entries(interno.costos).map(([ref, costo]) => ({ nombre: nombres.get(ref) ?? ref, costo })),
  };
  return v;
}

/** Avisos que puede leer cualquiera de los dos: sin montos de costo ni nombres de insumos. */
export function avisosPublicos(r: Resultado, x: { preciosDeHoy: boolean; hayViejos: boolean }): string[] {
  const a: string[] = [];
  if (r.sinCosto.length > 0) a.push(`Sin costo cargado: ${r.sinCosto.join(", ")}. No se puede calcular el precio mínimo; hace falta la aprobación de Jahnn.`);
  if (r.noPermiteDescuento) a.push("Este combo no permite descuento.");
  if (r.minimoPorTramo) a.push("El mínimo sube para que este grupo no pague menos en total que uno más chico.");
  if (x.hayViejos) a.push("Algún insumo del combo tiene un precio de más de 30 días.");
  if (x.preciosDeHoy) a.push("Se usaron los precios de hoy: todavía no hay precios cargados para la fecha del evento.");
  return a;
}
