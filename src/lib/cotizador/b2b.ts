/**
 * Cotizador B2B de Atelier · REGLAS, CUENTAS Y TEXTOS (puro). 28-dic-2026, decisiones de Jahnn:
 *   · Se cotiza al precio de lista B2B que ya usa el sistema. Cobrar menos necesita su aprobación.
 *   · Dos documentos: PEDIDO (cantidades, total y fecha de entrega) o LISTA de precios por unidad.
 * El administrador de Atelier no recibe costos ni margen: `interno` solo se agrega si la sesión puede verlos.
 * El margen se mide como en Recetas y costos, (precio − costo) ÷ precio, para que se compare con la misma meta.
 */

import Decimal from "decimal.js";
import type { SessionRole } from "@/lib/session-access";
import { margen } from "@/lib/precios-sugeridos";
import { textoTasa } from "@/lib/tasa-impuesto";
import { impuestoIncluido } from "./calculo";
import { lineasCargo, type Cargo } from "./cargos";
import { filasCargo, type DocumentoCotizacion } from "./documento";
import { fechaCorta, soles, textoCargo } from "./mensaje";
import { estadoEfectivo, fechaValida, motivoPorEstado, type Acceso, type Estado, type EstadoGuardado } from "./reglas";

export const ATELIER = { id: 1, prefijo: "ATE" } as const;

/** null = sin acceso. Lista blanca, igual que accesoCotizador: dirección y el administrador de Atelier. */
export function accesoB2B(role: SessionRole): Omit<Acceso, "sedes"> | null {
  if (role?.kind === "full") {
    const decide = role.quien === "jahnn" && !role.finanzas;
    return { verCostos: true, decide, firma: role.finanzas ? role.nombre ?? "Finanzas" : decide ? "Jahnn" : "Kelly" };
  }
  if (role?.kind === "admin" && role.sede === ATELIER.id) return { verCostos: false, decide: false, firma: role.nombre ?? "Administración Atelier" };
  return null;
}

export type TipoB2B = "pedido" | "lista";
export type ProductoB2B = { ref: string; nombre: string; categoria: string; precio: number; costo: number | null };
/** Una línea congelada. SIN costo: los costos van en `interno`. */
export type LineaB2B = { ref: string; nombre: string; lista: number; precio: number; cantidad: number | null };
export type EntradaB2B = {
  tipo: TipoB2B; cliente: string; ruc: string | null; contacto: string | null; entrega: string | null; lugar: string | null;
  /** precio null = el de lista. */
  items: { ref: string; cantidad: number | null; precio: number | null }[];
};

const MAX_LINEAS = 100;

export function validarB2B(e: EntradaB2B, hoy: string): string | null {
  if (e?.tipo !== "pedido" && e?.tipo !== "lista") return "Elige si es un pedido o una lista de precios.";
  if (typeof e.cliente !== "string" || !e.cliente.trim()) return "Escribe el nombre del cliente.";
  if (e.cliente.length > 100 || (e.contacto ?? "").length > 100 || (e.lugar ?? "").length > 150) return "Un dato del cliente es muy largo.";
  if (e.ruc && !/^\d{11}$/.test(e.ruc)) return "El RUC tiene 11 números.";
  if (e.tipo === "pedido") {
    if (!fechaValida(e.entrega)) return "Elige la fecha de entrega.";
    if (e.entrega < hoy) return "La fecha de entrega ya pasó.";
  }
  if (!Array.isArray(e.items) || e.items.length === 0) return "Agrega al menos un producto.";
  if (e.items.length > MAX_LINEAS) return `Hasta ${MAX_LINEAS} productos por cotización.`;
  if (new Set(e.items.map((i) => i?.ref)).size !== e.items.length) return "Hay un producto repetido.";
  for (const i of e.items) {
    if (typeof i.ref !== "string") return "Revisa los productos.";
    if (e.tipo === "pedido" && (!Number.isInteger(i.cantidad) || i.cantidad! < 1 || i.cantidad! > 100000)) return "Escribe la cantidad de cada producto.";
    if (i.precio !== null && !(Number.isFinite(i.precio) && i.precio >= 0.01 && i.precio < 10000)) return "Escribe un precio mayor a cero.";
  }
  return null;
}

/** Las líneas con el precio de lista del servidor. Un producto que ya no tiene precio B2B detiene todo. */
export function armarLineas(e: Pick<EntradaB2B, "tipo" | "items">, productos: ProductoB2B[]): { ok: true; lineas: LineaB2B[]; costos: Record<string, number | null> } | { ok: false; error: string } {
  const porRef = new Map(productos.map((p) => [p.ref, p]));
  const lineas: LineaB2B[] = [];
  const costos: Record<string, number | null> = {};
  for (const i of e.items) {
    const p = porRef.get(i.ref);
    if (!p) return { ok: false, error: "Un producto ya no tiene precio B2B. Quítalo y elige otro." };
    lineas.push({ ref: p.ref, nombre: p.nombre, lista: p.precio, precio: i.precio === null ? p.precio : new Decimal(i.precio).toDecimalPlaces(2).toNumber(), cantidad: e.tipo === "pedido" ? i.cantidad : null });
    costos[p.ref] = p.costo;
  }
  return { ok: true, lineas, costos };
}

export const bajoLista = (lineas: LineaB2B[]) => lineas.filter((l) => l.precio < l.lista);
export const subtotal = (l: Pick<LineaB2B, "precio" | "cantidad">) => new Decimal(l.precio).times(l.cantidad ?? 0).toNumber();
export const totalB2B = (lineas: Pick<LineaB2B, "precio" | "cantidad">[]) => lineas.reduce((t, l) => t.plus(new Decimal(l.precio).times(l.cantidad ?? 0)), new Decimal(0)).toNumber();

export type FilaB2B = {
  id: string; numero: string; tipo: TipoB2B; cliente: string; ruc: string | null; contacto: string | null; entrega: string | null; lugar: string | null;
  lineas: LineaB2B[]; total: number | null; tasa: number | null; costos: Record<string, number | null>;
  /** Packaging, delivery y servicio de un pedido; ya están sumados en `total`. */
  cargos?: Cargo[] | null;
  estado: EstadoGuardado; aprobacion: "aprobada" | "no_aprobada" | null; solicitudNota: string | null; respuestaNota: string | null;
  emitidaEl: string; validaHasta: string; condiciones: string[]; version: number; creadoPor: string;
};

/** Lo que solo ve la dirección. `margenTotal`: null en una lista (sin cantidades) o si falta un costo. */
export type InternoB2B = { lineas: { nombre: string; costo: number | null; margen: number | null }[]; costoTotal: number | null; margenTotal: number | null };

export function internoB2B(lineas: LineaB2B[], costos: Record<string, number | null>): InternoB2B {
  const costo = (ref: string) => { const c = costos[ref]; return c !== null && c !== undefined && c > 0 ? c : null; };
  const completo = lineas.every((l) => l.cantidad !== null && costo(l.ref) !== null);
  const costoTotal = completo ? lineas.reduce((t, l) => t.plus(new Decimal(costo(l.ref)!).times(l.cantidad!)), new Decimal(0)).toDecimalPlaces(2).toNumber() : null;
  return {
    lineas: lineas.map((l) => ({ nombre: l.nombre, costo: costo(l.ref), margen: margen(l.precio, costo(l.ref)) })),
    costoTotal, margenTotal: margen(totalB2B(lineas), costoTotal),
  };
}

export const motivoNoExportableB2B = (f: Pick<FilaB2B, "estado" | "aprobacion" | "lineas" | "validaHasta">, hoy: string) =>
  motivoPorEstado({ estado: f.estado, validaHasta: f.validaHasta, autorizado: f.aprobacion === "aprobada" || bajoLista(f.lineas).length === 0, sinAutorizar: "Hay un precio por debajo de la lista y no está aprobado." }, hoy);

export function mensajeB2B(f: Pick<FilaB2B, "tipo" | "lineas" | "total" | "entrega" | "validaHasta" | "cargos">): string {
  if (f.tipo === "lista") {
    return ["*Lista de precios de Yayi's Atelier*, con IGV incluido.", "", ...f.lineas.map((l) => `• ${l.nombre}: ${soles(l.precio)}`), "", `Precios válidos hasta el ${fechaCorta(f.validaHasta)}.`].join("\n");
  }
  return [
    `*Total: ${soles(f.total ?? 0)}*, con IGV incluido.`, "", "Tu pedido:",
    ...f.lineas.map((l) => `• ${l.nombre}: ${l.cantidad} × ${soles(l.precio)} = ${soles(subtotal(l))}`),
    ...lineasCargo(f.cargos, 1).map((l) => `• ${textoCargo(l)}`), "",
    `Entrega: ${fechaCorta(f.entrega!)}. Cotización válida hasta el ${fechaCorta(f.validaHasta)}.`,
  ].join("\n");
}

/** Lo que va al Word y al PDF: sin precio de lista (delataría la rebaja), sin costos y sin notas internas. */
export function documentoB2B(f: FilaB2B): DocumentoCotizacion {
  const pedido = f.tipo === "pedido";
  const dato = (k: string, v: string | null): [string, string][] => (v ? [[k, v]] : []);
  return {
    numero: f.numero, emision: fechaCorta(f.emitidaEl),
    tituloDatos: pedido ? "Datos del pedido" : "Datos del cliente",
    datos: [...dato("Cliente", f.cliente), ...dato("RUC", f.ruc), ...dato("Contacto", f.contacto), ...(pedido ? dato("Fecha de entrega", fechaCorta(f.entrega!)) : []), ...dato("Lugar de entrega", f.lugar), ["Atiende", "Yayi's Atelier"]],
    combo: [],
    tabla: pedido
      ? { titulo: "Productos", columnas: ["Producto", "Cantidad", "Precio por unidad", "Subtotal"], filas: [...f.lineas.map((l) => [l.nombre, String(l.cantidad), soles(l.precio), soles(subtotal(l))]), ...filasCargo(lineasCargo(f.cargos, 1))] }
      : { titulo: "Lista de precios", columnas: ["Producto", "Precio por unidad"], filas: f.lineas.map((l) => [l.nombre, soles(l.precio)]) },
    cifras: pedido ? [["Productos", String(f.lineas.length)], ["Unidades", String(f.lineas.reduce((t, l) => t + (l.cantidad ?? 0), 0))], ["Total", soles(f.total!)]] : [],
    impuesto: pedido ? `IGV incluido (${textoTasa(f.tasa!)}): ${soles(impuestoIncluido(f.total!, f.tasa!))}` : "Precios con IGV incluido.",
    vigencia: `${pedido ? "Cotización válida" : "Precios válidos"} hasta el ${fechaCorta(f.validaHasta)}.`,
    condiciones: f.condiciones,
  };
}

export type VistaB2B = Omit<FilaB2B, "costos" | "tasa" | "condiciones" | "estado" | "cargos"> & {
  cargos: Cargo[];
  estado: Estado; impuesto: string | null; mensaje: string | null; noExportable: string | null; interno?: InternoB2B;
};

/** Lista blanca, campo por campo: los costos solo salen si la sesión puede verlos. */
export function vistaB2B(f: FilaB2B, hoy: string, verCostos: boolean): VistaB2B {
  const noExportable = motivoNoExportableB2B(f, hoy);
  const v: VistaB2B = {
    id: f.id, numero: f.numero, tipo: f.tipo, cliente: f.cliente, ruc: f.ruc, contacto: f.contacto, entrega: f.entrega, lugar: f.lugar,
    lineas: f.lineas.map((l) => ({ ref: l.ref, nombre: l.nombre, lista: l.lista, precio: l.precio, cantidad: l.cantidad })),
    cargos: f.cargos ?? [], total: f.total, estado: estadoEfectivo(f, hoy), aprobacion: f.aprobacion, solicitudNota: f.solicitudNota, respuestaNota: f.respuestaNota,
    emitidaEl: f.emitidaEl, validaHasta: f.validaHasta, version: f.version, creadoPor: f.creadoPor,
    impuesto: f.tasa === null ? null : textoTasa(f.tasa), mensaje: noExportable ? null : mensajeB2B(f), noExportable,
  };
  if (verCostos) v.interno = internoB2B(f.lineas, f.costos);
  return v;
}
