import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// La pantalla importa acciones del servidor: aquí solo se pinta.
vi.mock("@/app/actions/metas-ventas-plan", () => ({}));
vi.mock("@/app/actions/objetivos", () => ({}));
vi.mock("@/app/actions/objetivos-presupuesto", () => ({}));
vi.mock("@/components/toast-provider", () => ({ useToast: () => ({ showToast: () => {} }) }));

import { SumaDeSedes, TarjetaMes } from "@/app/grupo/direccion/objetivos-mes";
import { avanceTarjeta, fechasEntre, sumaDeSedes } from "@/lib/objetivos-tarjeta";
import type { Linea } from "@/lib/presupuesto";

// Cifras inventadas: 24 días de atención, 1,000 por día.
const cerrados = new Set(fechasEntre("2027-01-01", "2027-01-07"));
type Props = Parameters<typeof TarjetaMes>[0];
function pintar(p: { hoy?: string; venta?: number; lineas?: Linea[]; objetivo?: number; soloMirar?: boolean; quitar?: string } = {}) {
  const avance = avanceTarjeta({
    mes: "2027-01", hoy: p.hoy ?? "2027-01-18", meta: 24_000, pesos: Array(7).fill(1), cerrados,
    ventas: fechasEntre("2027-01-08", "2027-01-17").filter((f) => f !== p.quitar).map((fecha) => ({ fecha, venta: p.venta ?? 1_100 })),
  });
  const props = {
    c: { mes: "2027-01", meta: 24_000, avance, anioPasado: { mes: "2026-01" } }, sede: "Centro", businessId: 3,
    r: { etiqueta: "Ventas 2026", contra: "en enero de 2026", monto: 30_000, esMeta: false, estimado: false },
    k: { tipo: "mismos_dias", base: 22_900, pct: 4.8, pctMesCompleto: -20 }, e: { meta: p.objetivo ?? 5 },
    pres: { lineasEbitda: p.lineas ?? [{ categoria: "PLANILLA", modo: "soles", valor: 24_100 }] },
    soloMirar: p.soloMirar ?? false, mesActual: "2027-01", onGuardado: () => {},
  };
  return renderToStaticMarkup(createElement(TarjetaMes, props as unknown as Props));
}
const texto = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

describe("la tarjeta de un mes", () => {
  it("dice meta, avance, falta por día y EBITDA en soles y %", () => {
    const html = pintar(), t = texto(html).replace(/\|/g, "");
    for (const x of ["Centro · Enero 2027", "En meta", "S/ 24,000", "+4.8% que en los mismos días de 2026", "Vendido: S/ 11,000 (46%)", "Debería ir: S/ 10,000", "S/ 929 por día en los 14 días que quedan", "Datos hasta el 17/01", "S/ 24,100", "−S/ 100 (−0.4%)", "Pérdida"]) expect(t).toContain(x);
    expect(html).toMatch(/text-red-700"><b[^>]*>−S\/ 100/);
  });
  it("pérdida en rojo aunque el objetivo también sea negativo", () => {
    expect(pintar({ objetivo: -10 })).toMatch(/text-red-700"><b[^>]*>−S\/ 100/);
  });
  it("mes sin empezar: gris, sin barra", () => {
    const html = pintar({ hoy: "2026-12-27" });
    expect(html).toContain("Por empezar");
    expect(html).not.toMatch(/role="img"|Debería ir|Vendido/);
  });
  it("avisa el día sin cargar y el presupuesto pasado", () => {
    expect(texto(pintar({ quitar: "2027-01-12" }))).toContain("Falta cargar: 12/01");
    expect(texto(pintar()).replace(/\|/g, "")).toContain("Presupuesto pasado por S/ 1,300");
  });
  it("un solo botón «Editar»; quien solo mira no lo ve", () => {
    expect(pintar().match(/aria-label="Editar/g)).toHaveLength(1);
    expect(pintar({ soloMirar: true })).not.toContain("Editar");
  });
});

describe("la suma de sedes", () => {
  it("cuatro casillas, solo con las sedes que se ven", () => {
    const meses = ["2027-01", "2027-02", "2027-03"];
    const sede = (s: string, meta: number) => ({ sede: s, celdas: meses.map((mes) => ({ mes, meta })) });
    const html = renderToStaticMarkup(createElement(SumaDeSedes, { titulo: "Meta del 1.er trimestre", suma: sumaDeSedes(meses, [sede("Fonavi", 1_000), sede("Centro", 500)]) }));
    expect(html.match(/<dt/g)).toHaveLength(4);
    expect(texto(html)).toContain("S/ 4,500");
    expect(html).toContain("Incluye lo que Atelier vende a las cafeterías");
  });
});
