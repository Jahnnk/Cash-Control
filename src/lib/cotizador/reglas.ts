/**
 * Cotizador de grupos · REGLAS (puro): quién entra, quién decide, los estados y la fecha de vencimiento.
 * El servidor pregunta aquí antes de leer o guardar; la pantalla usa lo mismo solo para mostrar u ocultar botones.
 */

import type { SessionRole } from "@/lib/session-access";

export const SEDES_COTIZADOR = [
  { id: 2, code: "fonavi", nombre: "Fonavi", prefijo: "FON" },
  { id: 3, code: "centro", nombre: "Centro", prefijo: "CEN" },
] as const;
export type SedeCode = (typeof SEDES_COTIZADOR)[number]["code"];
export const sedePorId = (id: number) => SEDES_COTIZADOR.find((s) => s.id === id) ?? null;

export type Acceso = {
  sedes: number[];
  /** Costos, ganancia y margen: la dirección (ya los ve en Recetas y costos). Una administradora, nunca. */
  verCostos: boolean;
  /** Aprobar, bajar del mínimo y cambiar la configuración: solo Jahnn. */
  decide: boolean;
  firma: string;
};

/**
 * Quién elimina (28-dic-2026, acordado con Jahnn): él, cualquiera; los demás, solo sus propios borradores. Así no
 * desaparece una que ya se envió ni una que espera su visto bueno.
 */
export const puedeEliminar = (c: { estado: Estado; creadoPor: string }, a: { decide: boolean; firma: string }) => a.decide || (c.estado === "borrador" && c.creadoPor === a.firma);
export const NO_ELIMINA = "Solo puedes eliminar los borradores que hiciste tú. Pídeselo a Jahnn.";

/** null = sin acceso. Lista blanca: un rol nuevo no entra hasta que se escriba aquí. */
export function accesoCotizador(role: SessionRole): Acceso | null {
  if (role?.kind === "full") {
    const decide = role.quien === "jahnn" && !role.finanzas;
    return { sedes: SEDES_COTIZADOR.map((s) => s.id), verCostos: true, decide, firma: role.finanzas ? role.nombre ?? "Finanzas" : decide ? "Jahnn" : "Kelly" };
  }
  if (role?.kind === "admin") {
    const s = sedePorId(role.sede);
    return s ? { sedes: [s.id], verCostos: false, decide: false, firma: role.nombre ?? `Administración ${s.nombre}` } : null;
  }
  return null;
}

export type EstadoGuardado = "borrador" | "por_aprobar" | "enviada" | "aceptada" | "rechazada";
/** «Vencida» no se guarda: se deduce del día (lección 13 de docs/CONTEXTO.md). */
export type Estado = EstadoGuardado | "vencida";
export const NOMBRE_ESTADO: Record<Estado, string> = {
  borrador: "Borrador", por_aprobar: "Por aprobar", enviada: "Enviada", aceptada: "Aceptada", rechazada: "Rechazada", vencida: "Vencida",
};

export const estadoEfectivo = (c: { estado: EstadoGuardado; validaHasta: string }, hoy: string): Estado =>
  c.estado === "enviada" && c.validaHasta < hoy ? "vencida" : c.estado;

export function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Vigencia desde la emisión, sin pasar de la fecha del evento. */
export function validaHasta(emision: string, dias: number, evento: string): string {
  const v = sumarDias(emision, dias);
  return v < evento ? v : evento;
}

/**
 * ¿El precio es el sugerido o más, o Jahnn lo aprobó? Desde el 28-dic-2026 (pedido suyo) TODA rebaja bajo el sugerido pide
 * su visto bueno, aunque respete el mínimo. También sin mínimo (falta un costo) y con el beneficio de colaborador.
 */
export const precioAutorizado = (c: { precio: number; sugerido: number; minimo: number | null; aprobada: boolean; colaborador: boolean }) =>
  c.aprobada || (!c.colaborador && c.minimo !== null && c.precio >= c.sugerido);

/** Mensaje, Word y PDF: nunca con un precio sin autorizar. Un borrador viejo se vuelve a guardar para tomar precios de hoy. */
export function motivoNoExportable(c: { estado: EstadoGuardado; precio: number; sugerido: number; minimo: number | null; aprobada: boolean; colaborador: boolean; validaHasta: string }, hoy: string): string | null {
  return motivoPorEstado({ ...c, autorizado: precioAutorizado(c), sinAutorizar: c.colaborador ? "El beneficio de colaborador no está aprobado." : "El precio está por debajo del sugerido y no está aprobado." }, hoy);
}

/** La parte común a las cotizaciones de grupos y a las B2B de Atelier. */
export function motivoPorEstado(c: { estado: EstadoGuardado; validaHasta: string; autorizado: boolean; sinAutorizar: string }, hoy: string): string | null {
  if (c.estado === "por_aprobar") return "Está por aprobar: se podrá enviar cuando Jahnn la apruebe.";
  if (!c.autorizado) return c.sinAutorizar;
  if (c.estado === "borrador" && c.validaHasta < hoy) return "Los precios de este borrador ya vencieron: ábrelo y guárdalo otra vez.";
  return null;
}

export const numeroCotizacion = (businessId: number, anio: number, n: number) => `COT-${sedePorId(businessId)!.prefijo}-${anio}-${String(n).padStart(3, "0")}`;

/** «COT-FON-2027-001 Cliente.docx», sin letras que un archivo no admite. */
export function nombreArchivo(numero: string, cliente: string, ext: "docx" | "pdf"): string {
  const c = cliente.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${numero} ${c}.${ext}`;
}

export type EntradaCotizacion = {
  sede: string; cliente: string; contacto: string | null; fechaEvento: string; hora: string | null; personas: number;
  partes: { nombre: string; unidades: number; refs: string[] }[];
};

export const fechaValida = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().startsWith(s);

export function validarPartes(partes: EntradaCotizacion["partes"]): string | null {
  if (!Array.isArray(partes) || partes.length === 0) return "Agrega al menos una parte al combo.";
  if (partes.length > 10) return "Hasta 10 partes por combo.";
  for (const p of partes) {
    if (typeof p?.nombre !== "string" || !p.nombre.trim() || p.nombre.length > 40) return "Ponle un nombre corto a cada parte (ej. «Bebida»).";
    if (!Array.isArray(p.refs) || p.refs.length === 0) return `Elige al menos un producto en «${p.nombre}».`;
    if (p.refs.length > 40 || p.refs.some((r) => typeof r !== "string") || new Set(p.refs).size !== p.refs.length) return `Revisa los productos de «${p.nombre}».`;
    if (!Number.isInteger(p.unidades) || p.unidades < 1 || p.unidades > 20) return `Las unidades por persona de «${p.nombre}» van de 1 a 20.`;
  }
  return null;
}

/** Lo necesario para calcular (todavía sin cliente). */
export function validarCalculo(e: Pick<EntradaCotizacion, "fechaEvento" | "personas" | "partes">, hoy: string): string | null {
  if (!fechaValida(e.fechaEvento)) return "Elige la fecha del evento.";
  if (e.fechaEvento < hoy) return "La fecha del evento ya pasó.";
  if (!Number.isInteger(e.personas) || e.personas < 1 || e.personas > 2000) return "Escribe para cuántas personas es.";
  return validarPartes(e.partes);
}

export function validarEntrada(e: EntradaCotizacion, hoy: string): string | null {
  if (typeof e.cliente !== "string" || !e.cliente.trim()) return "Escribe el nombre del cliente.";
  if (e.cliente.length > 100 || (e.contacto ?? "").length > 100) return "El nombre o el contacto es muy largo.";
  if (e.hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.hora)) return "Revisa la hora.";
  return validarCalculo(e, hoy);
}
