/**
 * El recetario de cocina en Word (27-nov-2026). Desde el 29-dic-2026 cada receta es una tarjeta con el diseño que
 * pidió Jahnn: banda verde con el código y el nombre; a la izquierda, ingredientes; a la derecha, preparación con el
 * título de cada paso en negrita y las características del producto final; abajo, total, usos, empaque y lo que falta
 * confirmar. Tres documentos con la misma tarjeta: una receta, una sección de la carta y el recetario completo.
 */

import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, Packer, PageNumber, Paragraph, ShadingType, Table, TableCell,
  TableLayoutType, TableRow, TabStopType, TextRun, VerticalAlignTable, WidthType,
} from "docx";
import type { Tarjeta } from "@/lib/recetario";

const VERDE = "3F8A63";
const VERDE_OSCURO = "1F5A3F";
const VERDE_CLARO = "E4F0E8";
const CREMA = "FAF6EC";
const CREMA_AVISO = "FBF0D4";
const OCRE = "8A6414";
const GRIS = "6B7280";
const TINTA = "2B2B2B";
const FUENTE = "Lato";

/** Anchos en twips (A4 con márgenes de 800): fijos, para que se vea igual en Word, Pages y Google Docs. */
const ANCHO = 10306;
/** Ingrediente · cantidad · unidad · preparación. Una sola tabla: una dentro de otra se rompe en Pages y Google Docs. */
const COL = [2700, 1040, 760, ANCHO - 4500];

type Alineacion = (typeof AlignmentType)[keyof typeof AlignmentType];
const NADA = { style: BorderStyle.NONE, size: 0, color: "auto" } as const;
const sinBordes = { top: NADA, bottom: NADA, left: NADA, right: NADA };
const LINEA = { style: BorderStyle.SINGLE, size: 6, color: "CFE0D6" } as const;

const t = (text: string, o: { b?: boolean; i?: boolean; size?: number; color?: string } = {}) =>
  new TextRun({ text, bold: o.b, italics: o.i, size: o.size ?? 19, color: o.color ?? TINTA, font: FUENTE });
/** `junto`: no separar del párrafo siguiente (así una tarjeta no se corta entre dos hojas). */
const p = (runs: TextRun[] | string, o: { align?: Alineacion; after?: number; before?: number; salto?: boolean; junto?: boolean; sangria?: number; nivel?: (typeof HeadingLevel)[keyof typeof HeadingLevel] } = {}) =>
  new Paragraph({
    children: typeof runs === "string" ? [t(runs)] : runs, alignment: o.align, heading: o.nivel,
    spacing: { after: o.after ?? 80, before: o.before ?? 0 }, pageBreakBefore: o.salto, keepNext: o.junto, keepLines: true,
    ...(o.sangria ? { indent: { left: o.sangria, hanging: o.sangria } } : {}),
  });

function celda(children: (Paragraph | Table)[], ancho: number, o: { fondo?: string; columnas?: number; filas?: number; margen?: [number, number]; izquierda?: number } = {}) {
  const [v, h] = o.margen ?? [70, 120];
  return new TableCell({
    children, columnSpan: o.columnas, rowSpan: o.filas, verticalAlign: VerticalAlignTable.TOP,
    width: { size: ancho, type: WidthType.DXA }, borders: sinBordes,
    shading: o.fondo ? { type: ShadingType.CLEAR, color: "auto", fill: o.fondo } : undefined,
    margins: { top: v, bottom: v, left: o.izquierda ?? h, right: h },
  });
}

/** Filas INGREDIENTE · CANT. · UND (crema alternado) con la preparación al costado, a lo alto de todas. */
function filasReceta(x: Tarjeta): TableRow[] {
  const cab = (s: string, k: number, align?: Alineacion) => celda([p([t(s, { b: true, size: 16, color: VERDE })], { after: 0, align, junto: true })], COL[k], { margen: [120, 80], izquierda: k === 0 ? 200 : 80 });
  const lineas = x.lineas.map((l, k) => {
    const o = { fondo: k % 2 === 0 ? CREMA : undefined, margen: [55, 80] as [number, number] };
    const nombre = celda([p([t(l.nombre)], { after: 0, junto: true })], COL[0], { ...o, izquierda: 200 });
    // Medida de cocina («4 líneas», «c/n»): ocupa cantidad y unidad.
    if (!l.unidad) return new TableRow({ cantSplit: true, children: [nombre, celda([p([t(l.cantidad, { b: true, color: VERDE })], { after: 0, align: AlignmentType.CENTER, junto: true })], COL[1] + COL[2], { ...o, columnas: 2 })] });
    return new TableRow({ cantSplit: true, children: [
      nombre,
      celda([p([t(l.cantidad, { b: true, color: VERDE })], { after: 0, align: AlignmentType.RIGHT, junto: true })], COL[1], o),
      celda([p([t(l.unidad, { color: GRIS })], { after: 0, junto: true })], COL[2], o),
    ] });
  });
  return [
    new TableRow({ children: [
      cab("INGREDIENTE", 0), cab("CANT.", 1, AlignmentType.RIGHT), cab("UND", 2),
      celda(textos(x), COL[3], { filas: lineas.length + 2, margen: [120, 200], izquierda: 280 }),
    ] }),
    ...lineas,
    // Fila vacía: si la preparación es más larga que los ingredientes, crece esta y no el último ingrediente.
    new TableRow({ children: [celda([p([t("", { size: 8 })], { after: 0, junto: true })], COL[0] + COL[1] + COL[2], { columnas: 3, margen: [0, 80] })] }),
  ];
}

const titulo = (s: string, before = 0) => p([t(s, { b: true, size: 16, color: VERDE })], { before, after: 70, junto: true });
const parrafos = (s: string) => s.split("\n").filter((x) => x.trim()).map((x) => p([t(x.trim())], { after: 60, junto: true }));

/** Preparación, características y recomendaciones (columna derecha). */
function textos(x: Tarjeta): Paragraph[] {
  const out = [titulo("PREPARACIÓN")];
  if (x.pasos.length === 0) {
    // Sin pasos en el sistema: el espacio queda en blanco para llenarlo a mano.
    for (let k = 0; k < 4; k++) out.push(p("", { after: 120, junto: true }));
  }
  x.pasos.forEach((s, k) => out.push(p([
    t(`${k + 1}.  `, { b: true, color: VERDE }), ...(s.titulo ? [t(`${s.titulo}: `, { b: true })] : []), t(s.texto),
  ], { after: 70, junto: true, sangria: 340 })));
  if (x.caracteristicas) out.push(titulo("CARACTERÍSTICAS DEL PRODUCTO FINAL", 120), ...parrafos(x.caracteristicas));
  if (x.recomendaciones) out.push(titulo("RECOMENDACIONES", 120), ...parrafos(x.recomendaciones));
  return out;
}

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Una receta = una tarjeta. */
function tarjeta(x: Tarjeta): Table {
  const usos = x.usadoEn.length > 8 ? `${x.usadoEn.slice(0, 8).join(", ")} y ${x.usadoEn.length - 8} más` : x.usadoEn.join(", ");
  const dato = (k: string, v: string) => [t(`${k}  `, { b: true, size: 16, color: VERDE_OSCURO }), t(v, { size: 18 })];
  const enFila = (ds: ([string, string | null])[]) => ds.filter((d): d is [string, string] => !!d[1])
    .flatMap(([k, v], n) => [...(n > 0 ? [t("   ·   ", { size: 18, color: GRIS })] : []), ...dato(k, v)]);
  const pie: { runs: TextRun[]; fondo: string }[] = [
    enFila([["TOTAL DE INSUMOS", x.total], ["RINDE", x.rinde], ["USADO EN", usos || null]]),
    enFila([["EMPAQUE", x.empaque.join(", ") || null]]),
    enFila([["VIDA ÚTIL", x.vidaUtil], ["ALMACENAMIENTO", x.almacenamiento], ["ROTULADO", x.rotulado]]),
  ].filter((r) => r.length > 0).map((runs) => ({ runs, fondo: VERDE_CLARO }));
  if (x.porConfirmar.length) pie.push({ runs: [t("POR CONFIRMAR  ", { b: true, size: 16, color: OCRE }), t(mayuscula(x.porConfirmar.join(" · ")), { size: 18, color: OCRE })], fondo: CREMA_AVISO });

  return new Table({
    width: { size: ANCHO, type: WidthType.DXA }, columnWidths: COL, layout: TableLayoutType.FIXED,
    borders: { top: LINEA, bottom: LINEA, left: LINEA, right: LINEA, insideHorizontal: NADA, insideVertical: NADA },
    rows: [
      new TableRow({ cantSplit: true, children: [celda([
        p([t(x.codigo ?? (x.clase === "base" ? "BASE" : "PRODUCTO"), { b: true, size: 16, color: "D9EDE1" })], { after: 0, junto: true }),
        p([t(x.nombre, { b: true, size: 30, color: "FFFFFF" })], { after: 0, junto: true }),
      ], ANCHO, { fondo: VERDE, columnas: 4, margen: [110, 200] })] }),
      ...filasReceta(x),
      ...pie.map((f, k) => new TableRow({ cantSplit: true, children: [
        celda([p(f.runs, { after: 0, junto: k < pie.length - 1 })], ANCHO, { fondo: f.fondo, columnas: 4, margen: [80, 200] }),
      ] })),
    ],
  });
}

const separador = () => p([t("", { size: 12 })], { after: 160 });

const REGLAS = [
  "Sigue la ficha, no la memoria. Los gramajes y pasos de este recetario son el estándar de Yayi’s. Cada producto debe salir igual, lo prepare quien lo prepare.",
  "Pesa siempre. Usa la balanza para cada ingrediente. La porción correcta cuida el sabor del cliente y el costo del negocio.",
  "Rotula y respeta la vida útil. Toda preparación base se guarda con nombre y fecha. Si pasó su vida útil o tienes dudas, no se usa: sepárala y avisa.",
  "Prueba antes de servir. Rectifica sal, dulzor y acidez antes del servicio.",
  "Si algo no cuadra, avisa. No cambies una receta por tu cuenta. Las mejoras se proponen al Administrador(a).",
];

const grande = (s: string, salto = false) => p([t(s, { b: true, size: 28, color: VERDE_OSCURO })], { salto, after: 120, junto: true, nivel: HeadingLevel.HEADING_1 });

/** El grupo de una tarjeta en el recetario: «Bases de Atelier», «Panadería · Atelier». */
const grupoDe = (x: Tarjeta) => (x.clase === "base" ? `Bases de ${x.sede === "Atelier" ? "Atelier" : "las cafeterías"}` : `${x.seccion} · ${x.sede}`);

function agrupar(xs: Tarjeta[]): { grupo: string; tarjetas: Tarjeta[] }[] {
  const out: { grupo: string; tarjetas: Tarjeta[] }[] = [];
  for (const x of xs) {
    const g = grupoDe(x);
    const ultimo = out[out.length - 1];
    if (ultimo?.grupo === g) ultimo.tarjetas.push(x); else out.push({ grupo: g, tarjetas: [x] });
  }
  return out;
}

type Seccion = { hijos: (Paragraph | Table)[]; columnas?: number };

function documento(tituloDoc: string, pie: string, secciones: Seccion[]) {
  return Packer.toBuffer(new Document({
    creator: "Yayi's", title: tituloDoc,
    styles: { default: { document: { run: { font: FUENTE, size: 19 } } } },
    sections: secciones.map((x) => ({
      properties: {
        page: { size: { width: 11906, height: 16838 }, margin: { top: 800, bottom: 800, left: 800, right: 800 } },
        ...(x.columnas ? { column: { count: x.columnas, space: 500 } } : {}),
      },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [
        t(`${pie} · `, { size: 16, color: GRIS }),
        new TextRun({ children: [PageNumber.CURRENT], size: 16, color: GRIS, font: FUENTE }),
      ] })] }) },
      children: x.hijos,
    })),
  }));
}

/** Una sola receta, para imprimirla suelta. */
export const recetaWord = (x: Tarjeta, fecha: string): Promise<Buffer> =>
  documento(x.nombre, `Yayi’s · ${x.nombre} · ${fecha}`, [{ hijos: [tarjeta(x), separador()] }]);

/** Varias recetas en un documento: portada, las 5 reglas, índice y una tarjeta por receta. */
export function recetarioWord(o: { titulo: string; subtitulo: string; codigo: string }, xs: Tarjeta[], fecha: string): Promise<Buffer> {
  const centro = { align: AlignmentType.CENTER } as const;
  const grupos = agrupar(xs);
  return documento(o.titulo, `${o.codigo} · ${o.titulo} · ${fecha}`, [
    { hijos: [
      p("", { after: 3200 }),
      p([t("YAYI’S", { size: 28, color: GRIS })], { ...centro, after: 40 }),
      p([t(o.titulo, { b: true, size: 60, color: VERDE_OSCURO })], { ...centro, after: 120 }),
      p([t(o.subtitulo, { size: 24, color: VERDE })], { ...centro, after: 600 }),
      p([t("Todo lo valioso se hace con tiempo", { i: true, size: 22, color: GRIS })], { ...centro, after: 1200 }),
      p([t(`${o.codigo}  ·  ${xs.length} recetas  ·  Generado del sistema  ·  ${fecha}`, { size: 18, color: GRIS })], centro),

      grande("Las 5 reglas de la cocina Yayi’s", true),
      ...REGLAS.map((x, k) => p([t(`${k + 1}  `, { b: true, size: 24, color: VERDE }), t(x, { size: 20 })], { after: 120 })),
      p([t("Unidades  ", { b: true, color: VERDE_OSCURO }), t("gr gramos · kg kilogramos · ml mililitros · lt litros · und unidad · cda cucharada · c/n cantidad necesaria")], { before: 240 }),
      p([t("Cambios  ", { b: true, color: VERDE_OSCURO }), t("Aprueba el CEO (receta, gramaje o insumo). Este recetario sale de las recetas de Yayi’s Cash Control.")]),
    ] },
    { columnas: 2, hijos: [
      grande("Índice"),
      ...grupos.flatMap((g) => [
        p([t(g.grupo, { b: true, size: 21, color: VERDE })], { before: 160, after: 60, junto: true }),
        ...g.tarjetas.map((x) => new Paragraph({
          tabStops: [{ type: TabStopType.LEFT, position: 1350 }], indent: { left: 1350, hanging: 1350 }, spacing: { after: 40 },
          children: [t(`${x.codigo ?? ""}\t`, { b: true, size: 15, color: GRIS }), t(x.nombre, { size: 18 })],
        })),
      ]),
    ] },
    { hijos: grupos.flatMap((g, k) => [grande(g.grupo, k > 0), ...g.tarjetas.flatMap((x) => [tarjeta(x), separador()])]) },
  ]);
}
