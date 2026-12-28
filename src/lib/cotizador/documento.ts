/**
 * Cotizador de grupos · LO QUE LLEVA EL DOCUMENTO del cliente (puro). El Word y el PDF se dibujan desde aquí y no reciben
 * nada más: este objeto no tiene costos, margen, precio mínimo ni notas internas. El único descuento que nombra es el de colaborador.
 */

import { impuestoIncluido } from "./calculo";
import { desglosar } from "./desglose";
import { fechaCorta, soles, textoBeneficio } from "./mensaje";
import { sedePorId } from "./reglas";
import { textoTasa } from "@/lib/tasa-impuesto";
import type { FilaCotizacion } from "./vista";

export type DocumentoCotizacion = {
  numero: string;
  emision: string;
  /** «Datos del evento», «Datos del pedido»… */
  tituloDatos: string;
  datos: [string, string][];
  /** Lo que recibe cada persona; vacío en un pedido B2B. */
  combo: string[];
  /** Tabla de productos. La primera columna es el nombre; las demás son números y van a la derecha. */
  tabla: { titulo: string | null; columnas: string[]; filas: string[][] } | null;
  /** Tres cuadros, el último es el total. Vacío en una lista de precios. */
  cifras: [string, string][];
  impuesto: string;
  vigencia: string;
  condiciones: string[];
};

export function documentoCotizacion(f: Pick<FilaCotizacion, "numero" | "businessId" | "cliente" | "contacto" | "fechaEvento" | "hora" | "personas" | "partes" | "precio" | "total" | "tasa" | "emitidaEl" | "validaHasta" | "condiciones"> & { interno: Pick<FilaCotizacion["interno"], "colaborador"> }, detallado = false): DocumentoCotizacion {
  return {
    numero: f.numero,
    emision: fechaCorta(f.emitidaEl),
    tituloDatos: "Datos del evento",
    datos: [
      ["Cliente", f.cliente],
      ...(f.contacto ? [["Contacto", f.contacto] as [string, string]] : []),
      ["Fecha del evento", fechaCorta(f.fechaEvento)],
      ["Hora", f.hora ?? "Por confirmar"],
      ["Sede", `Yayi's ${sedePorId(f.businessId)?.nombre ?? ""}`.trim()],
      ...(f.interno.colaborador ? [["Beneficio", textoBeneficio(f.interno.colaborador.porcentaje)] as [string, string]] : []),
    ],
    combo: f.partes.map((p) => p.texto),
    tabla: detallado ? {
      titulo: null, columnas: ["Producto", "Cantidad", "Precio por unidad", "Subtotal"],
      filas: desglosar(f.partes, f.precio, f.personas).map((l) => [l.nombre, String(l.cantidad), soles(l.unitario), soles(l.subtotal)]),
    } : null,
    cifras: [["Personas", String(f.personas)], ["Precio por persona", soles(f.precio)], ["Total", soles(f.total)]],
    impuesto: `IGV incluido (${textoTasa(f.tasa)}): ${soles(impuestoIncluido(f.total, f.tasa))}`,
    vigencia: `Cotización válida hasta el ${fechaCorta(f.validaHasta)}.`,
    condiciones: f.condiciones,
  };
}
