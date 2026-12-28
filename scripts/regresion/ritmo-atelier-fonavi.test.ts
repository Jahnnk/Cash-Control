/**
 * Regresión · las dos tablas de resultados que dio Jahnn (27-dic-2026): Atelier y Fonavi contra su ritmo de 2026, y las dos juntas.
 * Los montos reales viven en scripts/regresion/fixtures/ritmo-atelier-fonavi.json (fuera de GitHub: repo público).
 * Sin ese archivo, la prueba se salta.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { contraRitmo, type ComparacionVentas } from "../../src/lib/comparacion-ventas";
import { diasDeAtencion, fechasEntre, ventaAlRitmo } from "../../src/lib/objetivos-tarjeta";
import { partesDeAtelier, ventasJuntas, type VentasInternas } from "../../src/lib/ventas-juntas";

type Foto = {
  pesos: Record<string, number[]>;
  internas: VentasInternas;
  sedes: { businessId: number; mes: string; vendido: number; meta: number; ritmo: number; pct: string; porDia: number | null }[];
  juntas: { mes: string; antes: number; meta: number; pct: string }[];
  partesFebrero: { fonavi: number; resto: number; pctFonavi: string };
};
const RUTA = join(__dirname, "fixtures", "ritmo-atelier-fonavi.json");
const foto = existsSync(RUTA) ? (JSON.parse(readFileSync(RUTA, "utf8")) as Foto) : null;

describe.skipIf(foto === null)("Atelier y Fonavi contra su ritmo (cifras reales)", () => {
  const cerrados = new Set(fechasEntre("2027-01-01", "2027-01-07"));
  it("ritmo, cambio y soles por día de cada sede y mes", () => {
    for (const x of foto!.sedes) {
      const dias = diasDeAtencion(x.mes, cerrados);
      const base = ventaAlRitmo(dias, foto!.pesos[x.businessId])!;
      // La tabla redondeó cada promedio: difiere hasta 3 céntimos en el mes.
      expect(Math.abs(base - x.ritmo), `${x.businessId} ${x.mes}`).toBeLessThan(0.05);
      const r = contraRitmo(x.meta, { base, diasAtencion: dias.length })!;
      expect(r.igual ? "Igual" : r.pct.toFixed(1)).toBe(x.pct);
      if (x.porDia !== null) expect(Math.round(r.porDia)).toBe(x.porDia);
    }
  });
  it("las dos juntas con los mismos días", () => {
    const celdas = (id: number) => foto!.sedes.filter((s) => s.businessId === id).map((s) => ({
      mes: s.mes, meta: s.meta, comparacion: { tipo: "ritmo" } as ComparacionVentas,
      anioPasado: { mes: s.mes.replace("2027", "2026"), vendido: s.vendido }, atencion: s.mes === "2027-01" ? { dias: 24 } : null,
    }));
    const r = ventasJuntas({ meses: foto!.juntas.map((j) => j.mes), internas: foto!.internas, atelier: celdas(1), fonavi: celdas(2) })!;
    expect(r.filas.map((f) => ({ mes: f.mes, antes: Math.round(f.antes!), meta: Math.round(f.meta!), pct: f.pct!.toFixed(1) }))).toEqual(foto!.juntas);
  });
  it("de qué se compone la meta de febrero de Atelier", () => {
    const p = partesDeAtelier(foto!.sedes.find((s) => s.businessId === 1 && s.mes === "2027-02")!.meta, foto!.internas.fraccion)!;
    // La tabla de Jahnn va en soles enteros.
    expect(Math.abs(p.fonavi.monto - foto!.partesFebrero.fonavi)).toBeLessThan(1);
    expect(Math.abs(p.resto.monto - foto!.partesFebrero.resto)).toBeLessThan(1);
    expect(p.fonavi.pct.toFixed(1)).toBe(foto!.partesFebrero.pctFonavi);
  });
});
