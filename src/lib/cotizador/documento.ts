/**
 * Cotizador de grupos · LO QUE LLEVA EL DOCUMENTO del cliente (puro). El Word y el PDF se dibujan desde aquí y no reciben
 * nada más: este objeto no tiene costos, margen, precio mínimo, descuento ni notas internas.
 */

import { impuestoIncluido } from "./calculo";
import { fechaCorta, soles } from "./mensaje";
import { sedePorId } from "./reglas";
import { textoTasa } from "@/lib/tasa-impuesto";
import type { FilaCotizacion } from "./vista";

export type DocumentoCotizacion = {
  numero: string;
  emision: string;
  datos: [string, string][];
  combo: string[];
  cifras: [string, string][];
  impuesto: string;
  vigencia: string;
  condiciones: string[];
};

export function documentoCotizacion(f: Pick<FilaCotizacion, "numero" | "businessId" | "cliente" | "contacto" | "fechaEvento" | "hora" | "personas" | "partes" | "precio" | "total" | "tasa" | "emitidaEl" | "validaHasta" | "condiciones">): DocumentoCotizacion {
  return {
    numero: f.numero,
    emision: fechaCorta(f.emitidaEl),
    datos: [
      ["Cliente", f.cliente],
      ...(f.contacto ? [["Contacto", f.contacto] as [string, string]] : []),
      ["Fecha del evento", fechaCorta(f.fechaEvento)],
      ["Hora", f.hora ?? "Por confirmar"],
      ["Sede", `Yayi's ${sedePorId(f.businessId)?.nombre ?? ""}`.trim()],
    ],
    combo: f.partes.map((p) => p.texto),
    cifras: [["Personas", String(f.personas)], ["Precio por persona", soles(f.precio)], ["Total", soles(f.total)]],
    impuesto: `IGV incluido (${textoTasa(f.tasa)}): ${soles(impuestoIncluido(f.total, f.tasa))}`,
    vigencia: `Cotización válida hasta el ${fechaCorta(f.validaHasta)}.`,
    condiciones: f.condiciones,
  };
}
