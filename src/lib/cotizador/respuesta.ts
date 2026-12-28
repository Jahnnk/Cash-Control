/** El Word o el PDF de una cotización como respuesta de descarga. Lo usan las dos rutas de /api/cotizaciones. */
import { NextResponse } from "next/server";
import type { DocumentoCotizacion } from "./documento";
import { nombreArchivo } from "./reglas";

export async function respuestaDocumento(d: DocumentoCotizacion, cliente: string, pdf: boolean): Promise<NextResponse> {
  const buf = pdf ? (await import("./pdf")).cotizacionPdf(d) : await (await import("./word")).cotizacionWord(d);
  const archivo = nombreArchivo(d.numero, cliente, pdf ? "pdf" : "docx");
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": pdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${d.numero}.${pdf ? "pdf" : "docx"}"; filename*=UTF-8''${encodeURIComponent(archivo).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
      "Cache-Control": "no-store",
    },
  });
}
