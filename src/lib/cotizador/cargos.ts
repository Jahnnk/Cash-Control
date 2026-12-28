/**
 * Cotizador · CARGOS APARTE: packaging, delivery y servicio (puro). 28-dic-2026, pedido de Jahnn: «si se requiriese».
 *
 * Van FUERA del precio por persona (o del precio de lista): se suman al total, con IGV incluido, y el cliente los ve en su
 * propia línea. No reciben descuento, no mueven el sugerido ni el mínimo y no cuentan en el margen, porque no se sabe
 * cuánto cuestan. Se guardan en el JSON interno de cada tabla (sin columna nueva), pero NO son secretos.
 */

import Decimal from "decimal.js";

export const NOMBRE_CARGO = { packaging: "Packaging", delivery: "Delivery", servicio: "Servicio" } as const;
export type TipoCargo = keyof typeof NOMBRE_CARGO;
export const TIPOS_CARGO = Object.keys(NOMBRE_CARGO) as TipoCargo[];
/** `porPersona`: el monto se multiplica por las personas. En un pedido B2B siempre es un monto total. */
export type Cargo = { tipo: TipoCargo; monto: number; porPersona: boolean };

const MAXIMO = 10000;
export const montoValido = (n: number) => Number.isFinite(n) && n >= 0.01 && n <= MAXIMO;

/** Lo que mandó el navegador, revisado y ordenado. Sin cargos (o ausente) = lista vacía. */
export function leerCargos(x: unknown, conPersonas: boolean): { ok: true; cargos: Cargo[] } | { ok: false; error: string } {
  if (x === null || x === undefined) return { ok: true, cargos: [] };
  if (!Array.isArray(x) || x.length > TIPOS_CARGO.length) return { ok: false, error: "Revisa el packaging, el delivery y el servicio." };
  const cargos: Cargo[] = [];
  for (const c of x as Partial<Cargo>[]) {
    if (!c || !TIPOS_CARGO.includes(c.tipo as TipoCargo) || cargos.some((y) => y.tipo === c.tipo)) return { ok: false, error: "Revisa el packaging, el delivery y el servicio." };
    const tipo = c.tipo as TipoCargo;
    if (typeof c.monto !== "number" || !montoValido(c.monto)) return { ok: false, error: `Escribe cuánto se cobra por ${NOMBRE_CARGO[tipo].toLowerCase()}.` };
    cargos.push({ tipo, monto: new Decimal(c.monto).toDecimalPlaces(2).toNumber(), porPersona: conPersonas && c.porPersona === true });
  }
  return { ok: true, cargos: cargos.sort((a, b) => TIPOS_CARGO.indexOf(a.tipo) - TIPOS_CARGO.indexOf(b.tipo)) };
}

/** `cantidad` null = monto total, sin multiplicar. */
export type LineaCargo = { nombre: string; cantidad: number | null; unitario: number; subtotal: number };

export const lineasCargo = (cargos: Cargo[] | null | undefined, personas: number): LineaCargo[] => (cargos ?? []).map((c) => ({
  nombre: NOMBRE_CARGO[c.tipo], cantidad: c.porPersona ? personas : null, unitario: c.monto,
  subtotal: new Decimal(c.monto).times(c.porPersona ? personas : 1).toNumber(),
}));

export const totalCargos = (cargos: Cargo[] | null | undefined, personas: number) =>
  lineasCargo(cargos, personas).reduce((t, l) => t.plus(l.subtotal), new Decimal(0)).toNumber();

export const sumarSoles = (a: number, b: number) => new Decimal(a).plus(b).toDecimalPlaces(2).toNumber();
