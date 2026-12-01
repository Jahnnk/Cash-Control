/**
 * EIRS · Renderer PDF — el Reporte Ejecutivo (Board Report).
 *
 * RENDERER TONTO: recibe SOLO el ReportStory y maqueta. No calcula, no
 * consulta, no interpreta — toda la inteligencia y la prosa vienen del
 * cerebro (un test de imports lo vigila).
 *
 * Estructura: Portada · Executive Summary · Scorecard · Análisis del mes ·
 * Fortalezas · Riesgos · Rentabilidad · Presupuesto · Oportunidades ·
 * Proyecciones · Plan de acción · Anexos.
 */

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { ReportStory, Paragraph, UnitIntelligence, ResumenSimple } from "../types";
import { BRAND, PDF, fmtSoles, pageHeader, per, pageFooter, sectionTitle, trafficLabel } from "./design-system";
import { lineChart, barChart } from "./charts";

type Doc = jsPDF;

function lastY(doc: Doc): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 0;
}

/** Escribe párrafos con salto de página automático. Devuelve el y final. */
function writeParagraphs(doc: Doc, story: ReportStory, section: string, y: number, paragraphs: Paragraph[], bullet = "•"): number {
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const maxW = w - PDF.margin * 2 - 5;
  doc.setFontSize(PDF.body);
  for (const p of paragraphs) {
    const lines = doc.splitTextToSize(p.text, maxW) as string[];
    const blockH = lines.length * PDF.lineGap + 4;
    if (y + blockH > h - PDF.footerH - 6) {
      doc.addPage();
      y = pageHeader(doc, story, section);
    }
    doc.setFont("helvetica", "normal").setTextColor(BRAND.tone[p.tone] ?? BRAND.ink);
    doc.text(bullet, PDF.margin, y);
    doc.text(lines, PDF.margin + 5, y);
    y += blockH;
  }
  return y;
}

function coverPage(doc: Doc, story: ReportStory, intel: UnitIntelligence): void {
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  doc.setFillColor(BRAND.primary);
  doc.rect(0, 0, w, h, "F");
  doc.setFillColor(BRAND.primaryLight);
  doc.rect(0, h - 26, w, 26, "F");

  doc.setFont("helvetica", "bold").setTextColor("#FFFFFF");
  doc.setFontSize(11);
  doc.text("YAYI'S — EXECUTIVE INTELLIGENCE REPORT", w / 2, 48, { align: "center" });
  doc.setFontSize(30);
  doc.text(story.meta.title, w / 2, 78, { align: "center" });
  doc.setFontSize(17);
  doc.setFont("helvetica", "normal");
  doc.text(`Reporte Ejecutivo · ${story.meta.monthLabel}`, w / 2, 92, { align: "center" });

  // Score central. Si los datos del mes NO están completos, el número
  // se muestra igual pero MARCADO: un "32/100 · estado crítico" sobre un
  // mes a medio cargar es exactamente lo que hizo a Kelly desconfiar del
  // sistema entero. La cifra no se esconde; se le pone su condición al
  // lado, que es lo que un reporte serio hace.
  const cob = story.facts.cobertura;
  doc.setFontSize(52).setFont("helvetica", "bold");
  doc.text(String(intel.healthScore.total), w / 2, 140, { align: "center" });
  doc.setFontSize(11).setFont("helvetica", "normal");
  doc.text(
    cob && !cob.confiable ? "Salud del negocio / 100 — PRELIMINAR" : "Salud del negocio / 100",
    w / 2, 150, { align: "center" },
  );
  doc.setFontSize(12);
  doc.text(story.narrative.cover.statusLine, w / 2, 164, { align: "center" });

  // El aviso de cobertura va en la PORTADA y en grande: es lo primero
  // que Jahnn pidió ver, antes que cualquier cifra.
  if (cob) {
    const banda = cob.confiable ? BRAND.traffic.verde : BRAND.traffic.ambar;
    doc.setFillColor(banda);
    doc.rect(0, 182, w, 30, "F");
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor("#FFFFFF");
    doc.text(cob.confiable ? "DATOS COMPLETOS" : "ATENCIÓN: DATOS INCOMPLETOS", w / 2, 191, { align: "center" });
    doc.setFont("helvetica", "normal").setFontSize(8);
    const lineas = doc.splitTextToSize(cob.titular, w - 60) as string[];
    doc.text(lineas.slice(0, 3), w / 2, 197, { align: "center" });
    doc.setTextColor("#FFFFFF");
  }

  doc.setFontSize(9);
  const gen = new Date(story.meta.generatedAt).toLocaleString("es-PE", { dateStyle: "long", timeStyle: "short" });
  doc.text(`Generado automáticamente el ${gen}`, w / 2, h - 40, { align: "center" });
  doc.setFont("helvetica", "bold").setFontSize(10);
  doc.text("CONFIDENCIAL", w / 2, h - 15, { align: "center" });
}

/**
 * CEO DASHBOARD — el mes en UNA página: score, KPIs núcleo como tarjetas,
 * tendencia, riesgo y oportunidad #1, y las 3 decisiones. El directorio
 * que solo lea esta página ya puede discutir.
 */
function ceoDashboardPage(doc: Doc, story: ReportStory, intel: UnitIntelligence): void {
  const n = story.narrative;
  const w = doc.internal.pageSize.getWidth();
  doc.addPage();
  let y = pageHeader(doc, story, per(story, "El mes en una página"));
  y = sectionTitle(doc, y, "CEO Dashboard");

  // Score + estado (izquierda) — grande, legible en 2 segundos
  doc.setFont("helvetica", "bold").setFontSize(34).setTextColor(
    intel.healthScore.total >= 60 ? BRAND.traffic.verde : intel.healthScore.total >= 40 ? BRAND.traffic.ambar : BRAND.traffic.rojo,
  );
  doc.text(String(intel.healthScore.total), PDF.margin, y + 12);
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(BRAND.gray);
  doc.text("Salud del negocio /100", PDF.margin, y + 18);
  doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(BRAND.ink);
  const statusLines = doc.splitTextToSize(n.cover.statusLine, w - PDF.margin * 2 - 40) as string[];
  doc.text(statusLines, PDF.margin + 38, y + 8);
  y += 26;

  // Tarjetas KPI (los 5 núcleo), con acento de semáforo
  const core = ["ingresos", "ebitda", "margen", "flujo", "liquidez"]
    .map((id) => intel.kpis.find((k) => k.id === id))
    .filter((k): k is NonNullable<typeof k> => Boolean(k));
  const gap = 4;
  const cardW = (w - PDF.margin * 2 - gap * (core.length - 1)) / core.length;
  const cardH = 24;
  core.forEach((k, i) => {
    const x = PDF.margin + i * (cardW + gap);
    doc.setFillColor("#FFFFFF");
    doc.setDrawColor(BRAND.grayLight);
    doc.roundedRect(x, y, cardW, cardH, 1.5, 1.5, "FD");
    doc.setFillColor(BRAND.traffic[k.traffic]);
    doc.rect(x, y, 1.6, cardH, "F");
    doc.setFont("helvetica", "normal").setFontSize(6.8).setTextColor(BRAND.gray);
    doc.text(k.label.toUpperCase(), x + 4, y + 5.5);
    doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(BRAND.ink);
    const valTxt = k.unitSuffix === "S/" ? fmtSoles(k.value) : `${k.value.toLocaleString("es-PE")} ${k.unitSuffix}`;
    doc.text(valTxt, x + 4, y + 13);
    if (k.deltaPct !== null) {
      doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(k.deltaPct >= 0 ? BRAND.traffic.verde : BRAND.traffic.rojo);
      doc.text(`${k.deltaPct >= 0 ? "+" : ""}${k.deltaPct.toFixed(1)}${k.unitSuffix === "%" ? " pts" : "%"}`, x + 4, y + 19.5);
    }
  });
  y += cardH + 3;
  doc.setFont("helvetica", "normal").setFontSize(PDF.small).setTextColor(BRAND.gray);
  const dashboardNote = doc.splitTextToSize(
    "EBITDA mide lo vendido según Byte; Flujo es lo que ya se movió en banco+caja — no tienen por qué coincidir, el cobro de una venta tarda días en llegar al banco.",
    w - PDF.margin * 2,
  ) as string[];
  doc.text(dashboardNote, PDF.margin, y);
  y += dashboardNote.length * 3.5 + 3;

  // Tendencia (ventas/EBITDA 4 meses)
  const img = lineChart(intel.series.months, [
    { name: "Ventas", values: intel.series.sales, color: BRAND.primaryLight },
    { name: "EBITDA", values: intel.series.ebitda, color: BRAND.primary },
  ], 900, 300);
  if (img) {
    doc.addImage(img, "PNG", PDF.margin, y, w - PDF.margin * 2, 52);
    y += 58;
  }

  // Riesgo #1 y Oportunidad #1 (una línea cada uno)
  const topRisk = intel.risks[0];
  const topOpp = intel.opportunities[0];
  doc.setFontSize(PDF.body);
  if (topRisk) {
    doc.setFont("helvetica", "bold").setTextColor(BRAND.traffic.rojo);
    doc.text("RIESGO #1", PDF.margin, y);
    doc.setFont("helvetica", "normal").setTextColor(BRAND.ink);
    doc.text(doc.splitTextToSize(`${topRisk.metric} (impacto ${fmtSoles(topRisk.impact)})`, w - PDF.margin * 2 - 30) as string[], PDF.margin + 28, y);
    y += 7;
  }
  if (topOpp) {
    doc.setFont("helvetica", "bold").setTextColor(BRAND.traffic.verde);
    doc.text("OPORT. #1", PDF.margin, y);
    doc.setFont("helvetica", "normal").setTextColor(BRAND.ink);
    doc.text(doc.splitTextToSize(`${topOpp.metric} (impacto ${fmtSoles(topOpp.impact)})`, w - PDF.margin * 2 - 30) as string[], PDF.margin + 28, y);
    y += 9;
  }

  // Las 3 decisiones (compactas)
  doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.primary);
  doc.text(per(story, "LAS 3 DECISIONES DEL PRÓXIMO MES"), PDF.margin, y);
  y += 5.5;
  doc.setFont("helvetica", "normal").setTextColor(BRAND.ink);
  intel.decisions.slice(0, 3).forEach((d, i) => {
    doc.text(doc.splitTextToSize(`${i + 1}. ${d.action} — ${fmtSoles(d.impact)} · ${d.owner} · ${d.timeframe}`, w - PDF.margin * 2) as string[], PDF.margin, y);
    y += 6;
  });
}

function labeledBlock(doc: Doc, story: ReportStory, section: string, y: number, label: string, p: Paragraph | null): number {
  if (!p) return y;
  const h = doc.internal.pageSize.getHeight();
  if (y > h - PDF.footerH - 30) {
    doc.addPage();
    y = pageHeader(doc, story, section);
  }
  doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.primary);
  doc.text(label.toUpperCase(), PDF.margin, y);
  y += 5;
  return writeParagraphs(doc, story, section, y, [p], " ") + 2;
}

/**
 * ─────────────────────────────────────────────────────────────────────
 * EL REPORTE EN DOS PÁGINAS
 * ─────────────────────────────────────────────────────────────────────
 *
 * Kelly (9-sep-2026): "hay demasiado texto y sugerencias que no se
 * entienden". El reporte tenía 12 secciones y quien lo lee todos los
 * meses no llegaba al final; un reporte que no se lee no informa nada.
 *
 * Página 1 responde "¿cómo nos fue?": cobertura de datos arriba del
 * todo, las cifras del mes junto a su promedio de 3 meses, y una línea
 * por sede. Página 2 responde "¿qué hacemos?": qué mejoró, qué empeoró
 * y las decisiones. El detalle fino se queda en el Excel.
 *
 * Regla de escritura: cada línea es un número con su nombre, o una
 * frase que un número obliga a decir. Si una frase no sale de una cifra
 * concreta, no va.
 */

/** Página 1 · ¿Cómo nos fue? */
function paginaDelMes(doc: Doc, story: ReportStory, rs: ResumenSimple): void {
  const w = doc.internal.pageSize.getWidth();
  doc.addPage();
  let y = pageHeader(doc, story, per(story, "El mes"));

  // ── LO PRIMERO: ¿están completos los datos? ──
  // Va antes que cualquier cifra, que es literalmente lo que Jahnn pidió.
  const cob = rs.cobertura;
  const colorCob = cob.confiable ? BRAND.traffic.verde : BRAND.traffic.ambar;
  doc.setFillColor(colorCob);
  doc.rect(PDF.margin, y, w - PDF.margin * 2, 16, "F");
  doc.setFont("helvetica", "bold").setFontSize(9).setTextColor("#FFFFFF");
  doc.text(cob.confiable ? "DATOS COMPLETOS" : "ATENCIÓN — DATOS INCOMPLETOS", PDF.margin + 3, y + 5.5);
  doc.setFont("helvetica", "normal").setFontSize(7.5);
  doc.text(
    (doc.splitTextToSize(cob.titular, w - PDF.margin * 2 - 6) as string[]).slice(0, 2),
    PDF.margin + 3, y + 10.5,
  );
  y += 22;

  // ── Las tres cifras, cada una con su promedio de 3 meses ──
  doc.setTextColor(BRAND.ink);
  const cajaW = (w - PDF.margin * 2 - 8) / 3;
  const cifras: { rotulo: string; valor: string; abajo: string; color: string }[] = [
    {
      rotulo: per(story, "VENTAS DEL MES"), valor: fmtSoles(rs.total.ventas),
      abajo: rs.total.ventas3m !== null ? per(story, `prom. 3 meses ${fmtSoles(rs.total.ventas3m)}`) : "",
      color: BRAND.ink,
    },
    {
      rotulo: "GASTO OPERATIVO", valor: fmtSoles(rs.total.gastos),
      abajo: `${rs.total.ventas > 0 ? ((rs.total.gastos / rs.total.ventas) * 100).toFixed(0) : "—"}% de la venta`,
      color: BRAND.ink,
    },
    {
      rotulo: per(story, "RESULTADO DEL MES"), valor: fmtSoles(rs.total.resultado),
      abajo: rs.total.resultado3m !== null
        ? per(story, `prom. 3 meses ${fmtSoles(rs.total.resultado3m)} (${rs.total.margen3mPct?.toFixed(1)}%)`)
        : "",
      color: rs.total.resultado >= 0 ? BRAND.traffic.verde : BRAND.traffic.rojo,
    },
  ];
  cifras.forEach((c, i) => {
    const x = PDF.margin + i * (cajaW + 4);
    doc.setDrawColor(BRAND.grayLight).setFillColor("#F8FAFC");
    doc.roundedRect(x, y, cajaW, 24, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(BRAND.gray);
    doc.text(c.rotulo, x + 3, y + 5);
    doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(c.color);
    doc.text(c.valor, x + 3, y + 14);
    doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(BRAND.gray);
    doc.text(c.abajo, x + 3, y + 20);
  });
  y += 30;

  // ── El titular: UNA línea ──
  doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(BRAND.ink);
  doc.text(doc.splitTextToSize(rs.titular, w - PDF.margin * 2) as string[], PDF.margin, y);
  y += 6 + (doc.splitTextToSize(rs.titular, w - PDF.margin * 2) as string[]).length * 4;

  // ── Una línea por sede ──
  doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.primary);
  doc.text("POR SEDE", PDF.margin, y);
  y += 3;
  autoTable(doc, {
    startY: y,
    head: [["Sede", "Días", "Ventas", "Gasto", "Resultado", "Margen", per(story, "Prom. 3m")]],
    body: rs.sedes.map((s) => [
      s.unitName,
      s.cobertura ?? "—",
      fmtSoles(s.ventas),
      fmtSoles(s.gastos),
      fmtSoles(s.resultado),
      s.margenPct !== null ? `${s.margenPct.toFixed(1)}%` : "—",
      s.margen3mPct !== null ? `${s.margen3mPct.toFixed(1)}%` : "—",
    ]),
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: BRAND.primary, fontSize: 7.5 },
    columnStyles: {
      2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" },
      5: { halign: "right" }, 6: { halign: "right" },
    },
    margin: { left: PDF.margin, right: PDF.margin },
  });

  // ── El pie explica la columna que nadie entendería sola ──
  const yFin = lastY(doc) + 6;
  doc.setFont("helvetica", "italic").setFontSize(7).setTextColor(BRAND.gray);
  doc.text(
    doc.splitTextToSize(
      per(story, "El promedio de 3 meses está porque el Excel registra la compra el día que se paga, no cuando se consume: ") +
      per(story, "un mes que se abasteció fuerte parece malo y el siguiente parece bueno sin que el negocio haya cambiado. ") +
      per(story, "El mes es el dato; el promedio es la tendencia."),
      w - PDF.margin * 2,
    ) as string[],
    PDF.margin, yFin,
  );
}

/** Página 2 · ¿Qué hacemos? */
function paginaDeAcciones(doc: Doc, story: ReportStory, rs: ResumenSimple, intel: UnitIntelligence): void {
  const w = doc.internal.pageSize.getWidth();
  doc.addPage();
  let y = pageHeader(doc, story, "Qué hacemos");

  const mitad = (w - PDF.margin * 2 - 6) / 2;
  doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.traffic.verde);
  doc.text("QUÉ MEJORÓ", PDF.margin, y);
  doc.setTextColor(BRAND.traffic.rojo);
  doc.text("QUÉ EMPEORÓ", PDF.margin + mitad + 6, y);
  y += 6;

  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(BRAND.ink);
  const filas = Math.max(rs.mejoro.length, rs.empeoro.length, 1);
  let yy = y;
  for (let i = 0; i < filas; i++) {
    const izq = rs.mejoro[i]?.texto ?? (i === 0 ? "Sin cambios relevantes." : "");
    const der = rs.empeoro[i]?.texto ?? (i === 0 ? "Sin retrocesos relevantes." : "");
    const li = doc.splitTextToSize(izq, mitad) as string[];
    const ld = doc.splitTextToSize(der, mitad) as string[];
    doc.text(li, PDF.margin, yy);
    doc.text(ld, PDF.margin + mitad + 6, yy);
    yy += Math.max(li.length, ld.length) * 4 + 3;
  }
  y = yy + 6;

  // ── Las decisiones. Máximo 3, cada una con dueño y plazo. ──
  doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.primary);
  doc.text(per(story, "LAS 3 DECISIONES DEL PRÓXIMO MES"), PDF.margin, y);
  y += 3;
  const decisiones = intel.decisions.slice(0, 3);
  if (decisiones.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [["#", "Qué hacer", "Impacto", "Responsable", "Plazo"]],
      body: decisiones.map((d, i) => [
        String(i + 1), d.action, fmtSoles(d.impact), d.owner, d.timeframe,
      ]),
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 2, valign: "middle" },
      headStyles: { fillColor: BRAND.primary, fontSize: 7.5 },
      columnStyles: { 0: { cellWidth: 8 }, 2: { halign: "right", cellWidth: 24 } },
      margin: { left: PDF.margin, right: PDF.margin },
    });
    y = lastY(doc) + 8;
  } else {
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(BRAND.gray);
    doc.text(per(story, "Sin decisiones pendientes que el sistema pueda sustentar con cifras del mes."), PDF.margin, y + 5);
    y += 12;
  }

  // ── El riesgo #1, si lo hay. Uno solo: tres riesgos no se atienden. ──
  const riesgo = intel.risks[0];
  if (riesgo) {
    doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.traffic.rojo);
    doc.text("LO QUE MÁS PREOCUPA", PDF.margin, y);
    y += 5;
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(BRAND.ink);
    // El riesgo se dice con su MEDIDA, no con una etiqueta: "Insumos vs
    // promedio 3m: S/8,500 contra S/5,200" se entiende; "riesgo alto" no.
    const texto =
      `${riesgo.metric}: ${fmtSoles(riesgo.valueNow)}` +
      (riesgo.valueRef !== null ? ` contra ${fmtSoles(riesgo.valueRef)} de referencia` : "") +
      (riesgo.consequenceSoles !== null ? `. Si no se actúa: ${fmtSoles(riesgo.consequenceSoles)}.` : ".");
    doc.text(doc.splitTextToSize(texto, w - PDF.margin * 2) as string[], PDF.margin, y);
  }

  // ── Dónde está el detalle ──
  const h = doc.internal.pageSize.getHeight();
  doc.setFont("helvetica", "italic").setFontSize(7).setTextColor(BRAND.gray);
  doc.text(
    per(story, "El detalle por categoría, los movimientos del mes y la conciliación están en el Excel del mismo reporte."),
    PDF.margin, h - PDF.footerH - 6,
  );
}

export function renderPdf(story: ReportStory): { blob: Blob; filename: string } {
  const intel = story.intelligence.consolidated ?? story.intelligence.units[0];
  const n = story.narrative;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const w = doc.internal.pageSize.getWidth();

  // ── Portada ──
  coverPage(doc, story, intel);

  // ── LAS DOS PÁGINAS QUE SE LEEN ──
  //
  // Kelly (9-sep-2026): demasiado texto y sugerencias que no se
  // entienden. Estas dos responden las únicas dos preguntas de la
  // reunión mensual —cómo nos fue y qué hacemos— con números y sin
  // prosa generada. Van PRIMERO, antes que cualquier análisis: quien
  // solo lea hasta acá ya sabe lo que necesita.
  paginaDelMes(doc, story, story.resumen);
  paginaDeAcciones(doc, story, story.resumen, intel);

  // ── CEO Dashboard: el mes en UNA página ──
  ceoDashboardPage(doc, story, intel);

  // ── 1 · Executive Summary (¿Qué pasó?) ──
  doc.addPage();
  let y = pageHeader(doc, story, "1 · ¿Qué pasó?");
  y = sectionTitle(doc, y, "Executive Summary");
  y = writeParagraphs(doc, story, "Executive Summary", y, [n.executiveSummary.closing], " ") + 3;
  y = labeledBlock(doc, story, "Executive Summary", y, "Mayor logro", n.executiveSummary.achievement);
  y = labeledBlock(doc, story, "Executive Summary", y, "Mayor problema", n.executiveSummary.problem);
  y = labeledBlock(doc, story, "Executive Summary", y, "Principal riesgo", n.executiveSummary.risk);
  y = labeledBlock(doc, story, "Executive Summary", y, "Principal oportunidad", n.executiveSummary.opportunity);
  if (n.executiveSummary.keyDecisions.length > 0) {
    doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.primary);
    doc.text(per(story, "LAS DECISIONES DEL PRÓXIMO MES"), PDF.margin, y);
    y += 5;
    y = writeParagraphs(doc, story, "Executive Summary", y, n.executiveSummary.keyDecisions, " ");
  }

  // ── 2 · Scorecard ──
  doc.addPage();
  y = pageHeader(doc, story, "1 · ¿Qué pasó?");
  y = sectionTitle(doc, y, "Scorecard Ejecutivo");
  autoTable(doc, {
    startY: y,
    head: [["KPI", "Valor", "Variación", "Estado", "Lectura"]],
    body: intel.kpis.map((k) => [
      k.label,
      k.unitSuffix === "S/" ? fmtSoles(k.value) : `${k.value.toLocaleString("es-PE")} ${k.unitSuffix}`,
      k.deltaPct !== null ? `${k.deltaPct >= 0 ? "+" : ""}${k.deltaPct.toFixed(1)}${k.unitSuffix === "%" ? " pts" : "%"}` : "—",
      trafficLabel(k.traffic),
      n.kpiComments[k.id] ?? "",
    ]),
    margin: { left: PDF.margin, right: PDF.margin },
    headStyles: { fillColor: BRAND.primary },
    styles: { fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: 26 },
      1: { cellWidth: 24 },
      2: { cellWidth: 20 },
      3: { cellWidth: 18 },
      4: { cellWidth: w - PDF.margin * 2 - (26 + 24 + 20 + 18) },
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index === 3) {
        const k = intel.kpis[data.row.index];
        data.cell.styles.textColor = BRAND.traffic[k.traffic];
        data.cell.styles.fontStyle = "bold";
      }
    },
  });

  // ── 3 · Análisis del mes (¿Por qué pasó?) — incluye "lo que funcionó"
  //      para no repetir una página entera de fortalezas ──
  doc.addPage();
  y = pageHeader(doc, story, "2 · ¿Por qué pasó?");
  y = sectionTitle(doc, y, per(story, "Análisis del Mes"));
  y = writeParagraphs(doc, story, "2 · ¿Por qué pasó?", y, n.sections["month-analysis"]);
  if (n.sections.strengths.length > 0) {
    y += 3;
    doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.traffic.verde);
    doc.text("LO QUE FUNCIONÓ", PDF.margin, y);
    y += 5;
    y = writeParagraphs(doc, story, "2 · ¿Por qué pasó?", y, n.sections.strengths);
  }

  // ── 5 · Riesgos (¿Qué significa?) ──
  doc.addPage();
  y = pageHeader(doc, story, "3 · ¿Qué significa?");
  y = sectionTitle(doc, y, "Riesgos (ordenados por gravedad e impacto)");
  if (intel.risks.length === 0) {
    y = writeParagraphs(doc, story, "Riesgos", y, [{ text: per(story, "Sin riesgos relevantes detectados este mes."), tone: "positivo", derivedFrom: [] }]);
  } else {
    intel.risks.forEach((r, i) => {
      const p = n.sections.risks[i];
      if (p) y = writeParagraphs(doc, story, "Riesgos", y, [p]);
      const mit = n.mitigations[r.mitigationId];
      if (mit) {
        y = writeParagraphs(doc, story, "Riesgos", y, [{ text: `Mitigación recomendada: ${mit}`, tone: "neutro", derivedFrom: [r.id] }], ">") + 1;
      }
    });
  }

  // ── 6 · Rentabilidad (con gráfico de tendencia) ──
  doc.addPage();
  y = pageHeader(doc, story, "3 · ¿Qué significa?");
  y = sectionTitle(doc, y, "Análisis de Rentabilidad");
  const trendImg = lineChart(intel.series.months, [
    { name: "Ventas", values: intel.series.sales, color: BRAND.primaryLight },
    { name: "EBITDA", values: intel.series.ebitda, color: BRAND.primary },
  ]);
  if (trendImg) {
    doc.addImage(trendImg, "PNG", PDF.margin, y, w - PDF.margin * 2, 62);
    y += 68;
  }
  y = writeParagraphs(doc, story, "Rentabilidad", y, n.sections.profitability);
  autoTable(doc, {
    startY: y + 2,
    head: [[per(story, "Mes"), "Ventas", "Gastos operativos", "EBITDA", "Margen"]],
    body: intel.series.months.map((m, i) => [
      m,
      fmtSoles(intel.series.sales[i]),
      fmtSoles(intel.series.sales[i] - intel.series.ebitda[i]),
      fmtSoles(intel.series.ebitda[i]),
      `${intel.series.margin[i].toFixed(1)}%`,
    ]),
    margin: { left: PDF.margin, right: PDF.margin },
    headStyles: { fillColor: BRAND.primary },
    styles: { fontSize: 8.5 },
  });

  // ── 7 · Presupuesto ──
  const unitWithBudget = story.facts.units.find((u) => u.budget.length > 0);
  doc.addPage();
  y = pageHeader(doc, story, "3 · ¿Qué significa?");
  y = sectionTitle(doc, y, "Ejecución Presupuestal");
  y = n.sections.budget.length > 0
    ? writeParagraphs(doc, story, "Presupuesto", y, n.sections.budget)
    : writeParagraphs(doc, story, "Presupuesto", y, [{ text: "Esta unidad no tiene presupuesto con semáforo configurado.", tone: "neutro", derivedFrom: [] }]);
  if (unitWithBudget && story.meta.scopeKind === "unit") {
    autoTable(doc, {
      startY: y + 2,
      head: [["Categoría", "Presupuesto", "Gastado", "Estado"]],
      body: unitWithBudget.budget.map((b) => [
        b.category, fmtSoles(b.budgetSoles), fmtSoles(b.spent),
        trafficLabel(b.color === "red" ? "rojo" : b.color === "yellow" ? "ambar" : "verde"),
      ]),
      margin: { left: PDF.margin, right: PDF.margin },
      headStyles: { fillColor: BRAND.primary },
      styles: { fontSize: 8.5 },
    });
  }

  // ── 8 · Oportunidades ──
  doc.addPage();
  y = pageHeader(doc, story, "4 · ¿Qué haremos?");
  y = sectionTitle(doc, y, "Top Oportunidades");
  if (intel.opportunities.length === 0) {
    y = writeParagraphs(doc, story, "Oportunidades", y, [{ text: per(story, "Sin oportunidades detectadas con los datos del mes."), tone: "neutro", derivedFrom: [] }]);
  } else {
    autoTable(doc, {
      startY: y,
      head: [["Oportunidad", "Impacto", "Prioridad", "Dificultad", "Plazo"]],
      body: intel.opportunities.map((o) => [o.metric, fmtSoles(o.impact), `P${o.priority}`, o.ease, o.timeframe]),
      margin: { left: PDF.margin, right: PDF.margin },
      headStyles: { fillColor: BRAND.primary },
      styles: { fontSize: 8.5 },
    });
    y = lastY(doc) + 8;
    y = writeParagraphs(doc, story, "Oportunidades", y, n.sections.opportunities);
  }

  // ── 9 · Proyecciones ──
  doc.addPage();
  y = pageHeader(doc, story, "5 · ¿Qué esperamos?");
  y = sectionTitle(doc, y, per(story, "Proyecciones del Próximo Mes"));
  const projImg = barChart(
    intel.projections.scenarios.map((s) => ({
      label: s.scenario,
      value: s.liquidityEndNextMonth,
      color: s.scenario === "esperado" ? BRAND.primaryLight : s.scenario === "conservador" ? BRAND.traffic.ambar : BRAND.gray,
    })),
  );
  if (projImg) {
    doc.addImage(projImg, "PNG", PDF.margin, y, w - PDF.margin * 2, 58);
    y += 64;
  }
  y = writeParagraphs(doc, story, "Proyecciones", y, n.sections.projections);
  autoTable(doc, {
    startY: y + 2,
    head: [["Escenario", "Liquidez proyectada", "Flujo supuesto", "Base del supuesto"]],
    body: intel.projections.scenarios.map((s) => [s.scenario, fmtSoles(s.liquidityEndNextMonth), fmtSoles(s.monthlyNetFlow), s.basis]),
    margin: { left: PDF.margin, right: PDF.margin },
    headStyles: { fillColor: BRAND.primary },
    styles: { fontSize: 8 },
  });

  // ── 10 · Plan de acción ──
  doc.addPage();
  y = pageHeader(doc, story, "4 · ¿Qué haremos?");
  y = sectionTitle(doc, y, "Plan de Acción (máx. 5, por impacto)");
  autoTable(doc, {
    startY: y,
    head: [["#", "Acción", "Impacto", "Responsable", "Plazo"]],
    body: intel.decisions.map((d, i) => [String(i + 1), d.action, fmtSoles(d.impact), d.owner, d.timeframe]),
    margin: { left: PDF.margin, right: PDF.margin },
    headStyles: { fillColor: BRAND.primary },
    styles: { fontSize: 9 },
  });
  y = lastY(doc) + 8;
  y = writeParagraphs(doc, story, "Plan de Acción", y, n.sections["action-plan"]);

  // ── 11 · CIERRE: Para decisión del directorio ──
  doc.addPage();
  y = pageHeader(doc, story, "Cierre · Para decisión");
  y = sectionTitle(doc, y, "Para Decisión del Directorio");
  autoTable(doc, {
    startY: y,
    head: [["Las 3 decisiones", "Impacto", "Responsable", "Plazo"]],
    body: intel.decisions.slice(0, 3).map((d) => [d.action, fmtSoles(d.impact), d.owner, d.timeframe]),
    margin: { left: PDF.margin, right: PDF.margin },
    headStyles: { fillColor: BRAND.primary },
    styles: { fontSize: 9 },
  });
  y = lastY(doc) + 8;
  doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.primary);
  doc.text("LAS 3 PREGUNTAS QUE ESTA REUNIÓN DEBE RESOLVER", PDF.margin, y);
  y += 5.5;
  y = n.boardClose.questions.length > 0
    ? writeParagraphs(doc, story, "Cierre · Para decisión", y, n.boardClose.questions, " ")
    : writeParagraphs(doc, story, "Cierre · Para decisión", y, [{ text: per(story, "Sin preguntas abiertas que requieran acuerdo de socios este mes."), tone: "positivo", derivedFrom: [] }], " ");
  y += 3;
  doc.setFont("helvetica", "bold").setFontSize(PDF.body).setTextColor(BRAND.primary);
  doc.text("QUÉ ESPERAMOS SI ACTUAMOS", PDF.margin, y);
  y += 5.5;
  y = writeParagraphs(doc, story, "Cierre · Para decisión", y, [n.boardClose.expectedOutcome], " ");

  // ── 12+ · Anexos ──
  for (const u of story.facts.units) {
    doc.addPage();
    y = pageHeader(doc, story, `Anexo · ${u.unit.name}`);
    y = sectionTitle(doc, y, `Anexo — ${u.unit.name}`);
    doc.setFont("helvetica", "normal").setFontSize(PDF.small).setTextColor(BRAND.gray);
    doc.text(
      per(story, `Movimientos del mes: ${u.annex.movementCounts.incomes} ingresos · ${u.annex.movementCounts.expenses} egresos. Todo dato de este reporte es rastreable a estos registros.`),
      PDF.margin, y,
    );
    y += 6;
    autoTable(doc, {
      startY: y,
      head: [["Gasto por categoría", "Monto", "% del gasto op."]],
      body: u.annex.expensesByCategory.map((c) => [c.category, fmtSoles(c.amount), `${c.share.toFixed(1)}%`]),
      margin: { left: PDF.margin, right: PDF.margin },
      headStyles: { fillColor: BRAND.primary },
      styles: { fontSize: 8 },
    });
    autoTable(doc, {
      startY: lastY(doc) + 6,
      head: [[per(story, "Top 20 gastos del mes"), "Categoría", "Fecha", "Monto"]],
      body: u.annex.topExpenses.map((t) => [t.concept, t.category, t.date, fmtSoles(t.amount)]),
      margin: { left: PDF.margin, right: PDF.margin },
      headStyles: { fillColor: BRAND.primary },
      styles: { fontSize: 8 },
    });
  }

  // ── Pies de página ──
  const total = doc.getNumberOfPages();
  for (let p = 2; p <= total; p++) {
    doc.setPage(p);
    pageFooter(doc, p, `${story.meta.title} · ${story.meta.monthLabel}`);
  }

  const filename = `Yayis-${story.meta.title.replace(/[^a-zA-Z0-9]+/g, "-")}-${story.meta.month}-Reporte-Ejecutivo.pdf`;
  return { blob: doc.output("blob"), filename };
}
