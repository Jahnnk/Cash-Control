/** Cotizador de grupos · la misma cotización en PDF, con jsPDF (ya estaba en el proyecto: sin servicios de pago). */

import { jsPDF } from "jspdf";
import type { DocumentoCotizacion } from "./documento";
import { LATO_BOLD, LATO_REGULAR, LOGO_ALTO, LOGO_ANCHO, LOGO_PNG } from "./marca";

type Color = [number, number, number];
const OSCURO: Color = [0, 76, 64], MEDIO: Color = [9, 139, 95], GRIS: Color = [107, 114, 128], TINTA: Color = [31, 41, 55], BLANCO: Color = [255, 255, 255];
const X = 20, FIN = 190, ANCHO = FIN - X, ABAJO = 280;

export function cotizacionPdf(d: DocumentoCotizacion): Buffer {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.addFileToVFS("Lato-Regular.ttf", LATO_REGULAR).addFont("Lato-Regular.ttf", "Lato", "normal");
  doc.addFileToVFS("Lato-Bold.ttf", LATO_BOLD).addFont("Lato-Bold.ttf", "Lato", "bold");
  doc.setProperties({ title: `Cotización ${d.numero}`, creator: "Yayi's" });
  let y = 20;
  const letra = (tam: number, color: Color, negrita = false) => { doc.setFont("Lato", negrita ? "bold" : "normal").setFontSize(tam).setTextColor(...color); };
  const espacio = (alto: number) => { if (y + alto > ABAJO) { doc.addPage(); y = 20; } };
  const parrafo = (texto: string, x: number, ancho: number) => {
    const lineas = doc.splitTextToSize(texto, ancho) as string[];
    for (const l of lineas) { espacio(5); doc.text(l, x, y); y += 5; }
  };
  const titulo = (x: string) => {
    y += 6; espacio(16);
    letra(11.5, MEDIO, true); doc.text(x, X, y);
    doc.setDrawColor(...MEDIO).setLineWidth(0.3).line(X, y + 2, FIN, y + 2);
    y += 8.5;
  };

  doc.addImage(`data:image/png;base64,${LOGO_PNG}`, "PNG", X, 17, 45, (45 * LOGO_ALTO) / LOGO_ANCHO);
  letra(16, OSCURO, true); doc.text("COTIZACIÓN", FIN, 21, { align: "right" });
  letra(11.5, MEDIO, true); doc.text(d.numero, FIN, 27, { align: "right" });
  letra(9.5, GRIS); doc.text(`Fecha de emisión: ${d.emision}`, FIN, 32, { align: "right" });
  y = 40;

  titulo("Datos del evento");
  for (const [k, v] of d.datos) {
    letra(10.5, TINTA, true);
    const lineas = doc.splitTextToSize(v, ANCHO - 46) as string[];
    espacio(lineas.length * 5 + 3);
    doc.text(lineas, X + 46, y);
    letra(10.5, GRIS); doc.text(k, X, y);
    y += lineas.length * 5 - 2.4;
    doc.setDrawColor(209, 213, 219).setLineWidth(0.2).line(X, y, FIN, y);
    y += 5.4;
  }
  titulo("Cada persona recibe");
  for (const c of d.combo) {
    espacio(6); letra(10.5, MEDIO, true); doc.text("•", X, y);
    letra(10.5, TINTA); parrafo(c, X + 5, ANCHO - 5); y += 1.2;
  }
  titulo("Precio");
  espacio(28);
  const w = ANCHO / 3;
  d.cifras.forEach(([k, v], i) => {
    const total = i === 2;
    doc.setFillColor(...(total ? OSCURO : ([240, 247, 244] as Color))).rect(X + w * i, y - 3, w, 18, "F");
    letra(9, total ? BLANCO : GRIS); doc.text(k, X + w * i + w / 2, y + 3, { align: "center" });
    letra(total ? 16 : 14, total ? BLANCO : OSCURO, true); doc.text(v, X + w * i + w / 2, y + 10.5, { align: "center" });
  });
  y += 20;
  letra(9.5, GRIS); doc.text(d.impuesto, FIN, y, { align: "right" });
  y += 2;
  titulo("Vigencia y condiciones");
  letra(10.5, TINTA, true); parrafo(d.vigencia, X, ANCHO); y += 1;
  letra(10.5, TINTA);
  for (const c of d.condiciones) { parrafo(c, X, ANCHO); y += 1; }
  letra(8.5, GRIS); doc.text("Yayi's · Masa Madre & Café · Cajamarca", 105, 288, { align: "center" });
  return Buffer.from(doc.output("arraybuffer"));
}
