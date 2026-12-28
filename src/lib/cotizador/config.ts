/**
 * Cotizador de grupos · CONFIGURACIÓN (puro). Vive en la tabla `cotizador_config` (una fila) y la edita solo Jahnn.
 * El margen mínimo NO sale nunca hacia una administradora: con él y el precio mínimo se despeja el costo.
 */

export type Tramo = {
  /** Desde cuántas personas rige (el tramo termina donde empieza el siguiente). */
  desde: number;
  /** Descuento MÁXIMO en %: el precio mínimo siempre manda. */
  descuento: number;
};

export type Atajo = {
  nombre: string;
  /** Cómo se escribe en el mensaje cuando el combo lleva todas sus opciones: «café (pasado o americano)». */
  texto: string;
  refs: string[];
};

export type ConfigCotizador = {
  tramos: Tramo[];
  /** % sobre el precio regular para un colaborador. REEMPLAZA al descuento de grupo (no se suma) y siempre lo aprueba Jahnn. */
  descuentoColaborador: number;
  /** Margen mínimo después de impuesto, en %, con la combinación más cara. */
  margenMinimo: number;
  vigenciaDias: number;
  condiciones: string;
  adelanto: string;
  cancelacion: string;
  atajos: Atajo[];
  /** Clientes B2B de Atelier (28-dic-2026). Va en la misma fila; si falta, valen los textos vacíos. */
  b2b: ConfigB2B;
};

export type ConfigB2B = { vigenciaDias: number; pago: string; entrega: string; condiciones: string };

/** Lo mismo que siembra el SQL. Solo se usa si la fila trae un campo vacío o dañado. */
export const CONFIG_INICIAL: ConfigCotizador = {
  tramos: [{ desde: 1, descuento: 0 }, { desde: 10, descuento: 10 }, { desde: 20, descuento: 15 }, { desde: 31, descuento: 20 }],
  descuentoColaborador: 20,
  margenMinimo: 40,
  vigenciaDias: 7,
  condiciones: "La cantidad de personas y las opciones elegidas se confirman antes del evento.",
  adelanto: "",
  cancelacion: "",
  atajos: [],
  b2b: { vigenciaDias: 15, pago: "", entrega: "", condiciones: "" },
};

export function validarConfig(c: ConfigCotizador): string | null {
  if (!Array.isArray(c.tramos) || c.tramos.length === 0) return "Falta la tabla de descuentos.";
  if (c.tramos[0].desde !== 1) return "El primer tramo empieza en 1 persona.";
  for (let i = 0; i < c.tramos.length; i++) {
    const t = c.tramos[i];
    if (!Number.isInteger(t.desde) || (i > 0 && t.desde <= c.tramos[i - 1].desde)) return "Cada tramo debe empezar con más personas que el anterior.";
    if (!Number.isFinite(t.descuento) || t.descuento < 0 || t.descuento > 90) return "Cada descuento va de 0% a 90%.";
  }
  if (!Number.isFinite(c.descuentoColaborador) || c.descuentoColaborador < 0 || c.descuentoColaborador > 90) return "El descuento de colaborador va de 0% a 90%.";
  if (!Number.isFinite(c.margenMinimo) || c.margenMinimo < 0 || c.margenMinimo > 90) return "El margen mínimo va de 0% a 90%.";
  if (!Number.isInteger(c.vigenciaDias) || c.vigenciaDias < 1 || c.vigenciaDias > 90) return "La vigencia va de 1 a 90 días.";
  if ([c.condiciones, c.adelanto, c.cancelacion].some((t) => typeof t !== "string" || t.length > 600)) return "Cada condición admite hasta 600 letras.";
  if (!Array.isArray(c.atajos) || c.atajos.length > 12) return "Hasta 12 atajos.";
  for (const a of c.atajos) {
    if (!a.nombre?.trim() || a.nombre.length > 40) return "Cada atajo necesita un nombre corto.";
    if (!a.texto?.trim() || a.texto.length > 80) return `Falta cómo se escribe «${a.nombre}» en el mensaje.`;
    if (!Array.isArray(a.refs) || a.refs.length === 0 || a.refs.length > 30) return `El atajo «${a.nombre}» no tiene productos.`;
  }
  if (!Number.isInteger(c.b2b?.vigenciaDias) || c.b2b.vigenciaDias < 1 || c.b2b.vigenciaDias > 90) return "La vigencia de Atelier va de 1 a 90 días.";
  if ([c.b2b.pago, c.b2b.entrega, c.b2b.condiciones].some((t) => typeof t !== "string" || t.length > 600)) return "Cada condición de Atelier admite hasta 600 letras.";
  return null;
}

/** Deja solo los campos conocidos (lo que llegue de más no se guarda). */
export function limpiarConfig(c: Partial<ConfigCotizador> | null | undefined): ConfigCotizador {
  const b = { ...CONFIG_INICIAL, ...(c ?? {}) };
  const at = { ...CONFIG_INICIAL.b2b, ...(b.b2b ?? {}) };
  return {
    tramos: b.tramos.map((t) => ({ desde: Number(t.desde), descuento: Number(t.descuento) })),
    descuentoColaborador: Number(b.descuentoColaborador), margenMinimo: Number(b.margenMinimo), vigenciaDias: Number(b.vigenciaDias),
    condiciones: String(b.condiciones ?? "").trim(), adelanto: String(b.adelanto ?? "").trim(), cancelacion: String(b.cancelacion ?? "").trim(),
    atajos: b.atajos.map((a) => ({ nombre: String(a.nombre ?? "").trim(), texto: String(a.texto ?? "").trim(), refs: [...new Set((a.refs ?? []).map(String))] })),
    b2b: { vigenciaDias: Number(at.vigenciaDias), pago: String(at.pago ?? "").trim(), entrega: String(at.entrega ?? "").trim(), condiciones: String(at.condiciones ?? "").trim() },
  };
}
