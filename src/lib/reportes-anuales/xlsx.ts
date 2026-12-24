/** Reportes anuales · escribe el libro en Excel. Renderer tonto: recibe las hojas armadas, no toca la base. */

import ExcelJS from "exceljs";
import type { Libro } from "./armar";
import { ddmm, nombreSede, type Celda, type Hoja, type TipoColumna } from "./tipos";

const VERDE = "FF004C40";
const FORMATO: Record<TipoColumna, string | undefined> = { texto: undefined, monto: "#,##0.00", precio: "#,##0.0000", numero: "#,##0.##", pct: "0.0%", fecha: "dd/mm/yyyy" };
const ANCHO: Record<TipoColumna, number> = { texto: 14, monto: 14, precio: 13, numero: 11, pct: 11, fecha: 12 };

export const nombreArchivo = (hoy: string) => `CashControl_Reportes_${hoy}.xlsx`;

function cabecera(r: ExcelJS.Row) {
  r.font = { bold: true, color: { argb: "FFFFFFFF" } };
  r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDE } };
  r.alignment = { vertical: "middle", wrapText: true };
  r.height = 32;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
/** Las fechas van a medianoche UTC: así Excel muestra el mismo día, sin correrse por la zona horaria. */
const valor = (v: Celda, tipo: TipoColumna) =>
  tipo === "fecha" && typeof v === "string" && FECHA.test(v) ? new Date(`${v}T00:00:00Z`)
  : tipo === "pct" && typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v;

export function rangoDe(h: Hoja): { primera: string | null; ultima: string | null } {
  const xs = h.columnaFecha === null ? [] : h.filas.map((f) => f[h.columnaFecha!]).filter((x): x is string => typeof x === "string" && x !== "").sort();
  return { primera: xs[0] ?? null, ultima: xs.at(-1) ?? null };
}
const enTexto = (x: string | null) => (x === null ? "—" : FECHA.test(x) ? ddmm(x) : x);

export async function escribirLibro(l: Libro, descargado: string): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Cash Control";

  const lee = wb.addWorksheet("0 Léeme", { views: [{ showGridLines: false }] });
  lee.columns = [28, 14, 52, 15, 15, 10, 70, 90].map((width) => ({ width }));
  lee.addRow(["Reportes anuales de Cash Control"]).font = { bold: true, size: 16, color: { argb: VERDE } };
  lee.addRow(["Descargado", descargado]);
  lee.addRow(["Sede", l.filtro.sede === null ? "Todas" : nombreSede(l.filtro.sede)]);
  lee.addRow(["Meses", `${l.filtro.desde} a ${l.filtro.hasta}`]);
  for (const n of l.notas) lee.addRow(["Nota", n]);
  lee.addRow([]);
  cabecera(lee.addRow(["Hoja", "Estado", "De dónde sale", "Primera fecha", "Última fecha", "Filas", "Por qué no está completo", "Observaciones"]));
  for (const h of l.hojas) {
    const e = l.estados.find((x) => x.clave === h.clave)!, r = rangoDe(h);
    lee.addRow([h.nombre, e.estado, h.origen, enTexto(r.primera), enTexto(r.ultima), h.filas.length, e.motivo, h.observaciones.join("\n")]).alignment = { wrapText: true, vertical: "top" };
  }
  for (const e of l.estados.filter((x) => x.estado === "Sin permiso")) lee.addRow([e.nombre, "No incluida", "", "—", "—", 0, e.motivo, ""]).alignment = { wrapText: true, vertical: "top" };

  for (const h of l.hojas) {
    const ws = wb.addWorksheet(h.nombre, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = h.columnas.map((c) => ({ width: c.ancho ?? ANCHO[c.tipo], style: FORMATO[c.tipo] ? { numFmt: FORMATO[c.tipo]! } : {} }));
    cabecera(ws.addRow(h.columnas.map((c) => c.titulo)));
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: h.columnas.length } };
    for (const f of h.filas) ws.addRow(f.map((v, i) => valor(v, h.columnas[i].tipo)));
  }
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
