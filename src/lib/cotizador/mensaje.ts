/**
 * Cotizador de grupos · TEXTOS para el cliente (puro): el mensaje para copiar y las líneas del combo que también usa
 * el Word. Aquí solo entran datos públicos (nombres, precio, total): no hay forma de que se cuele un costo.
 */

import type { LineaCargo } from "./cargos";
import type { Atajo } from "./config";

export type OpcionTexto = { ref: string; nombre: string };

/** «S/ 1,280.00». */
export const soles = (n: number) => `S/ ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fechaCorta = (iso: string) => iso.split("-").reverse().join("/");

/**
 * El nombre que ve el cliente. La carta a veces guarda uno corto por sección («Fresa» dentro de «Jugos»): gana el más
 * largo de los dos y, si empatan, el de la carta. Se quitan las marcas internas (⭐, «- mostrador»).
 */
export function nombreCliente(nombre: string, nombreCarta: string | null | undefined): string {
  const limpio = (s: string) => s.replace(/⭐/g, "").replace(/\s*[-(]\s*mostrador\)?/gi, "").replace(/\s+/g, " ").trim();
  const a = limpio(nombre), b = limpio(nombreCarta ?? "");
  const largo = (s: string) => (s ? s.split(" ").length : 0);
  return largo(b) >= largo(a) && b ? b : a;
}

/** Igual, si además Jahnn lo renombró en la ficha: manda el nombre nuevo, salvo donde la carta usa uno corto («Fresa»). */
export function nombreClienteDe(c: { nombre: string; nombreCarta: string | null; nombreEnlace?: string | null }): string {
  if (c.nombreEnlace === undefined) return nombreCliente(c.nombre, c.nombreCarta);
  const antes = nombreCliente(c.nombre, c.nombreEnlace);
  return antes === nombreCliente(c.nombreEnlace ?? c.nombre, null) ? nombreCliente(c.nombreCarta ?? c.nombre, null) : antes;
}

const minusculas = (s: string) => s.toLocaleLowerCase("es").replace(/yayi[’']?s/g, "Yayi's");
const mayuscula = (s: string) => s.charAt(0).toLocaleUpperCase("es") + s.slice(1);

/** Un nombre de la carta («PIE DE MANZANA») como se le escribe al cliente: «Pie de manzana». */
export const nombreEnTexto = (s: string) => mayuscula(minusculas(s));

/** «a, b o c» (y «u» antes de o-/ho-). */
export function unirConO(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  const ultimo = xs[xs.length - 1];
  return `${xs.slice(0, -1).join(", ")} ${/^h?[oó]/i.test(ultimo) ? "u" : "o"} ${ultimo}`;
}

const esFemenino = (nombre: string) => {
  const p = nombre.trim().split(/\s+/)[0]?.toLocaleLowerCase("es") ?? "";
  return /(a|ión)$/.test(p);
};

/** Una línea del combo: «Una bebida: jugo, café (pasado o americano) o infusión». */
export function textoParte(parte: { nombre: string; unidades: number; opciones: OpcionTexto[] }, atajos: Atajo[]): string {
  if (parte.opciones.length === 1) {
    const n = mayuscula(minusculas(parte.opciones[0].nombre));
    return parte.unidades > 1 ? `${parte.unidades} × ${n}` : n;
  }
  // Un atajo completo se nombra junto; lo que sobre, uno por uno. En el orden en que se agregó.
  const refs = new Set(parte.opciones.map((o) => o.ref));
  const grupoDe = new Map<string, Atajo>();
  for (const a of atajos) {
    if (a.refs.length < 2 || !a.refs.every((r) => refs.has(r) && !grupoDe.has(r))) continue;
    for (const r of a.refs) grupoDe.set(r, a);
  }
  const partes: string[] = [];
  const dichos = new Set<Atajo>();
  for (const o of parte.opciones) {
    const g = grupoDe.get(o.ref);
    if (!g) partes.push(minusculas(o.nombre));
    else if (!dichos.has(g)) { dichos.add(g); partes.push(g.texto); }
  }
  const nombre = parte.nombre.trim();
  const cabeza = parte.unidades > 1 ? `${mayuscula(minusculas(nombre))} (${parte.unidades} por persona)` : `${esFemenino(nombre) ? "Una" : "Un"} ${minusculas(nombre)}`;
  return `${cabeza}: ${unirConO(partes)}`;
}

/** Cómo se le dice al cliente. El nombre del colaborador es interno: aquí no va. */
/** Con otro precio que el del % (lo puso una persona), no se promete un %. */
export const textoBeneficio = (porcentaje: number | null) => (porcentaje === null ? "Precio especial por ser colaborador de Yayi's" : `${porcentaje}% de descuento por ser colaborador de Yayi's`);

/** «Packaging: 15 × S/ 1.00 = S/ 15.00» o «Delivery: S/ 50.00». */
export const textoCargo = (l: LineaCargo) => `${l.nombre}: ${l.cantidad === null ? "" : `${l.cantidad} × ${soles(l.unitario)} = `}${soles(l.subtotal)}`;

/** El mensaje para Slack o WhatsApp (los dos ponen en negrita lo que va entre asteriscos). */
export function mensajeCotizacion(c: {
  precio: number; total: number; lineas: string[]; eligen: boolean; hora: string | null;
  /** El beneficio de colaborador, si lo lleva. */
  beneficio?: { porcentaje: number | null } | null;
  /** Con él, el mensaje dice además cuánto cuesta cada producto. */
  detalle?: { nombre: string; cantidad: number; unitario: number; subtotal: number }[];
  /** Packaging, delivery y servicio: ya van en el total. */
  cargos?: LineaCargo[];
}): string {
  const pedir = c.eligen
    ? c.hora ? "Por favor, confirmar cuántas personas eligen cada opción." : "Por favor, confirmar la hora y cuántas personas eligen cada opción."
    : c.hora ? "Por favor, confirmar la cantidad de personas." : "Por favor, confirmar la hora y la cantidad de personas.";
  return [
    `*Precio: ${soles(c.precio)} por persona. Total: ${soles(c.total)}*, con IGV incluido.`,
    ...(c.beneficio ? [`${c.beneficio.porcentaje === null ? "" : "Incluye "}${textoBeneficio(c.beneficio.porcentaje)}.`] : []),
    "",
    "Cada persona recibe:",
    ...c.lineas.map((l) => `• ${l}`),
    ...(c.detalle?.length ? ["", "Precio de cada producto:", ...c.detalle.map((d) => `• ${d.nombre}: ${d.cantidad} × ${soles(d.unitario)} = ${soles(d.subtotal)}`)] : []),
    ...(c.cargos?.length ? ["", "El total también incluye:", ...c.cargos.map((l) => `• ${textoCargo(l)}`)] : []),
    "",
    pedir,
  ].join("\n");
}
