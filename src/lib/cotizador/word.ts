/** Cotizador de grupos · la cotización en Word (misma base que lib/recetario-word.ts). Fondo blanco, una página A4. */

import { AlignmentType, BorderStyle, Document, Footer, ImageRun, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlignTable, WidthType } from "docx";
import type { DocumentoCotizacion } from "./documento";
import { LATO_BOLD, LATO_REGULAR, LOGO_ALTO, LOGO_ANCHO, LOGO_PNG } from "./marca";

const OSCURO = "004C40", MEDIO = "098B5F", GRIS = "6B7280", TINTA = "1F2937", LINEA = "D1D5DB";
const FUENTE = "Lato";
const NADA = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } as const;
const SIN = { top: NADA, bottom: NADA, left: NADA, right: NADA };
const ANCHO = 9640; // A4 menos márgenes, en twips.

type Alinear = (typeof AlignmentType)[keyof typeof AlignmentType];
const t = (text: string, o: { b?: boolean; size?: number; color?: string } = {}) => new TextRun({ text, bold: o.b, size: o.size ?? 21, color: o.color ?? TINTA, font: FUENTE });
const p = (runs: TextRun[], o: { align?: Alinear; after?: number; before?: number; keep?: boolean } = {}) =>
  new Paragraph({ children: runs, alignment: o.align, spacing: { after: o.after ?? 60, before: o.before ?? 0 }, keepLines: true, keepNext: o.keep });
const titulo = (x: string) => new Paragraph({
  children: [t(x, { b: true, size: 23, color: MEDIO })], spacing: { before: 300, after: 120 }, keepNext: true,
  border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: MEDIO, space: 4 } },
});

function tabla(anchos: number[], filas: TableCell[][]) {
  return new Table({
    width: { size: ANCHO, type: WidthType.DXA }, columnWidths: anchos,
    borders: { ...SIN, insideHorizontal: NADA, insideVertical: NADA },
    rows: filas.map((children) => new TableRow({ children, cantSplit: true })),
  });
}
const celda = (children: Paragraph[], ancho: number, o: { fondo?: string; linea?: boolean; lados?: number } = {}) => new TableCell({
  children, width: { size: ancho, type: WidthType.DXA }, verticalAlign: VerticalAlignTable.CENTER,
  shading: o.fondo ? { type: ShadingType.CLEAR, color: "auto", fill: o.fondo } : undefined,
  borders: o.linea ? { ...SIN, bottom: { style: BorderStyle.SINGLE, size: 4, color: LINEA } } : SIN,
  margins: { top: 90, bottom: 90, left: o.lados ?? 0, right: o.lados ?? 0 },
});

/** Productos con su precio. Si pasa de una página, los títulos de las columnas se repiten. */
function tablaProductos(x: NonNullable<DocumentoCotizacion["tabla"]>) {
  const otras = x.columnas.length - 1;
  const ancho = otras > 1 ? 1750 : 2600;
  const anchos = [ANCHO - ancho * otras, ...Array<number>(otras).fill(ancho)];
  const fila = (textos: string[], cabeza: boolean) => new TableRow({
    cantSplit: true, tableHeader: cabeza,
    children: textos.map((v, i) => celda([p([t(v, { b: cabeza || i === otras, size: cabeza ? 18 : 20, color: cabeza ? GRIS : TINTA })], { align: i === 0 ? AlignmentType.LEFT : AlignmentType.RIGHT, after: 0 })], anchos[i], { linea: true })),
  });
  return new Table({
    width: { size: ANCHO, type: WidthType.DXA }, columnWidths: anchos,
    borders: { ...SIN, insideHorizontal: NADA, insideVertical: NADA },
    rows: [fila(x.columnas, true), ...x.filas.map((f) => fila(f, false))],
  });
}

export async function cotizacionWord(d: DocumentoCotizacion): Promise<Buffer> {
  const ancho = 170;
  const tercio = Math.floor(ANCHO / 3);
  const doc = new Document({
    creator: "Yayi's", title: `Cotización ${d.numero}`,
    fonts: [{ name: FUENTE, data: Buffer.from(LATO_REGULAR, "base64"), bold: Buffer.from(LATO_BOLD, "base64") }],
    styles: { default: { document: { run: { font: FUENTE, size: 21, color: TINTA } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1000, bottom: 900, left: 1133, right: 1133 } } },
      footers: { default: new Footer({ children: [p([t("Yayi's · Masa Madre & Café · Cajamarca", { size: 17, color: GRIS })], { align: AlignmentType.CENTER, after: 0 })] }) },
      children: [
        tabla([4820, 4820], [[
          celda([new Paragraph({ children: [new ImageRun({
            type: "png", data: Buffer.from(LOGO_PNG, "base64"), transformation: { width: ancho, height: Math.round((ancho * LOGO_ALTO) / LOGO_ANCHO) },
            altText: { name: "Logo de Yayi's", title: "Yayi's", description: "Logo de Yayi's" },
          })] })], 4820),
          celda([
            p([t("COTIZACIÓN", { b: true, size: 32, color: OSCURO })], { align: AlignmentType.RIGHT, after: 20 }),
            p([t(d.numero, { b: true, size: 23, color: MEDIO })], { align: AlignmentType.RIGHT, after: 20 }),
            p([t(`Fecha de emisión: ${d.emision}`, { size: 19, color: GRIS })], { align: AlignmentType.RIGHT, after: 0 }),
          ], 4820),
        ]]),
        titulo(d.tituloDatos),
        tabla([2600, ANCHO - 2600], d.datos.map(([k, v]) => [celda([p([t(k, { color: GRIS })], { after: 0 })], 2600, { linea: true }), celda([p([t(v, { b: true })], { after: 0 })], ANCHO - 2600, { linea: true })])),
        ...(d.combo.length ? [titulo("Cada persona recibe")] : []),
        ...d.combo.map((x) => new Paragraph({ children: [t("•", { b: true, color: MEDIO }), t(`\t${x}`)], spacing: { after: 80 }, indent: { left: 300, hanging: 300 }, tabStops: [{ type: "left", position: 300 }], keepLines: true })),
        titulo(d.tabla?.titulo ?? "Precio"),
        ...(d.tabla ? [tablaProductos(d.tabla), p([], { after: 60 })] : []),
        ...(d.cifras.length ? [tabla([tercio, tercio, ANCHO - tercio * 2], [d.cifras.map(([k, v], i) => celda([
          p([t(k, { size: 18, color: i === 2 ? "FFFFFF" : GRIS })], { align: AlignmentType.CENTER, after: 30 }),
          p([t(v, { b: true, size: i === 2 ? 32 : 28, color: i === 2 ? "FFFFFF" : OSCURO })], { align: AlignmentType.CENTER, after: 0 }),
        ], i === 2 ? ANCHO - tercio * 2 : tercio, { fondo: i === 2 ? OSCURO : "F0F7F4", lados: 100 }))])] : []),
        p([t(d.impuesto, { size: 19, color: GRIS })], { align: AlignmentType.RIGHT, before: 100, after: 0 }),
        titulo("Vigencia y condiciones"),
        p([t(d.vigencia, { b: true })]),
        ...d.condiciones.flatMap((c) => c.split("\n").filter((x) => x.trim()).map((x) => p([t(x.trim())]))),
      ],
    }],
  });
  return Packer.toBuffer(doc);
}
