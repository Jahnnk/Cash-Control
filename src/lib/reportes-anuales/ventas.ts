/** Reportes anuales · hoja 1 (ventas diarias) y hoja 2 (ventas por producto). Puro. */

import { MAX_DIAS_SIGUIENTES, resolverVentasPorDia, sumarDias, type EleccionDia, type FuentesDia, type VentaFecha } from "@/lib/kpis/venta-del-dia";
import { canalDeLinea } from "@/lib/product-matching";
import { finDelMes } from "./filtro";
import { r2, r4 } from "./tipos";

/**
 * La venta oficial de cada día, mes por mes, con la misma regla y la misma ventana que el cargador único
 * (lib/kpis/ventas-loader.ts). Se lee todo el rango una vez y aquí se separa por mes.
 */
export function eleccionPorDia(f: FuentesDia, meses: string[]): Map<string, EleccionDia> {
  const out = new Map<string, EleccionDia>();
  for (const mes of meses) {
    const ini = `${mes}-01`, fin = finDelMes(mes), tope = sumarDias(fin, MAX_DIAS_SIGUIENTES);
    const corta = (a: string, b: string): FuentesDia => {
      const en = (xs: VentaFecha[]) => xs.filter((x) => x.date >= a && x.date <= b);
      return { byte: en(f.byte), kelly: en(f.kelly), registro: en(f.registro) };
    };
    for (const [d, x] of resolverVentasPorDia(corta(ini, fin), corta(sumarDias(fin, 1), tope)).dias) out.set(d, x);
  }
  return out;
}

export type CambioVenta = { date: string; antes: number | null; despues: number; creadoEn: string };
/** Desde cuándo el sistema anota quién corrige una venta. */
export const INICIO_HISTORIAL = "2026-11-01";
const ORIGEN = { byte: "Byte", excel: "Excel", admin: "Manual" } as const;

export type FilaVenta = {
  fecha: string; businessId: number; total: number; pedidos: number | null; descuentos: number | null;
  origen: string; corregido: string; original: number | null; detalle: string;
};

export function filasVentas(p: {
  businessId: number; dias: Map<string, EleccionDia>;
  reporte: Map<string, { pedidos: number | null; descuentos: number | null }>;
  byte: Map<string, number>; cambios: CambioVenta[];
}): FilaVenta[] {
  return [...p.dias.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([fecha, x]) => {
    const deEseDia = p.cambios.filter((c) => c.date === fecha && c.antes !== null && Math.abs(c.antes - c.despues) >= 0.005)
      .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn));
    const manda = x.fuente === "admin" && deEseDia.length > 0;
    const detalle: string[] = [];
    if (x.motivo === "dias-juntos") detalle.push("Byte juntó varios días en uno: se usa lo anotado día por día.");
    if (x.motivo === "admin-confirma-excel") detalle.push(`Byte decía ${r2(p.byte.get(fecha) ?? 0).toFixed(2)}; el Excel y el administrador coinciden en otra cifra.`);
    if (x.motivo === "sin-desempate") detalle.push("Las fuentes no coinciden y no hay tercera cifra que decida.");
    if (deEseDia.length > 0 && !manda) detalle.push(`El administrador corrigió su registro, pero manda ${ORIGEN[x.fuente]}.`);
    const rep = p.reporte.get(fecha);
    return {
      fecha, businessId: p.businessId, total: r2(x.total), pedidos: rep?.pedidos ?? null, descuentos: rep?.descuentos ?? null,
      origen: ORIGEN[x.fuente],
      // Antes del historial no se sabe si un registro manual fue corregido.
      corregido: manda ? "Sí" : x.fuente === "admin" && fecha < INICIO_HISTORIAL ? "No disponible" : "No",
      original: manda ? r2(deEseDia[0].antes!) : null,
      detalle: detalle.join(" "),
    };
  });
}

export type ProductoMes = {
  mes: string; businessId: number; nombreByte: string; producto: string | null; categoria: string | null; canal: string | null; unidades: number; venta: number;
};
export function canalDe(p: Pick<ProductoMes, "businessId" | "nombreByte" | "canal">): string {
  if (p.businessId !== 1) return "Público";
  const c = p.canal ?? canalDeLinea(p.nombreByte);
  return c === "Y" ? "Venta interna a cafeterías" : c === "P" ? "B2B" : "Sin canal en Byte";
}
export const precioPromedio = (venta: number, unidades: number) => (unidades > 0 ? r4(venta / unidades) : null);
