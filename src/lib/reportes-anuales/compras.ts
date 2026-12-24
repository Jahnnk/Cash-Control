/** Reportes anuales · hoja 5 (compras de insumos) y hoja 6 (cambio de precio). Puro. */

import { claveNombre } from "@/lib/proveedores";
import { r2, r4, sumar } from "./tipos";

/** Una compra con cantidad, de Control de Caja: `total` = lo pagado por `cantidad` unidades. */
export type Compra = { fecha: string; businessId: number | null; insumo: string; proveedor: string; cantidad: number; unidad: string; total: number };

export type CambioPrecio = {
  insumo: string; unidad: string; gasto: number; compras: number;
  precioBase: number | null; base: string; fechaBase: string | null;
  precioUltimo: number | null; fechaUltimo: string | null; cambio: number | null; detalle: string;
};

/** Un cambio mayor a 50% en tan poco tiempo suele ser otra presentación con el mismo nombre de unidad. */
const CAMBIO_RARO = 0.5;

const promedio = (xs: Compra[]) => {
  const cantidad = xs.reduce((t, x) => t + x.cantidad, 0);
  return cantidad > 0 ? r4(sumar(xs.map((x) => x.total)) / cantidad) : null;
};

/**
 * Los insumos con más gasto y cómo cambió su precio. Agrupa por insumo Y unidad: un kilo nunca se compara con una bolsa.
 * Base = precio promedio del primer mes (abril); sin compras ese mes, la primera compra posterior.
 */
export function cambiosDePrecio(compras: Compra[], mesBase: string, top = 20): CambioPrecio[] {
  const grupos = new Map<string, Compra[]>();
  for (const c of compras) {
    if (c.fecha < `${mesBase}-01`) continue;
    const k = `${claveNombre(c.insumo)}|${claveNombre(c.unidad)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), c]);
  }
  return [...grupos.values()].map((xs): CambioPrecio => {
    const g = [...xs].sort((a, b) => a.fecha.localeCompare(b.fecha));
    const conCantidad = g.filter((x) => x.cantidad > 0);
    const delMes = conCantidad.filter((x) => x.fecha.startsWith(mesBase));
    const primera = conCantidad[0]?.fecha ?? null, ultima = conCantidad.at(-1)?.fecha ?? null;
    const base = delMes.length > 0 ? delMes : conCantidad.filter((x) => x.fecha === primera);
    const precioBase = promedio(base), precioUltimo = promedio(conCantidad.filter((x) => x.fecha === ultima));
    const unaSola = primera === ultima;
    const cambio = precioBase && precioUltimo !== null && !unaSola ? (precioUltimo - precioBase) / precioBase : null;
    return {
      insumo: g[0].insumo, unidad: g[0].unidad, gasto: sumar(g.map((x) => x.total)), compras: g.length,
      precioBase, base: precioBase === null ? "Sin cantidad registrada" : delMes.length > 0 ? "Promedio del mes" : "Primera compra registrada", fechaBase: primera,
      precioUltimo, fechaUltimo: ultima,
      cambio,
      detalle: precioBase === null ? "Solo hay montos, sin cantidad." : unaSola ? "Hay compras de un solo día: no se puede medir el cambio."
        // Un «paquete» puede ser de 1 o de 8 rollos: la unidad se llama igual y el precio no se compara.
        : cambio !== null && Math.abs(cambio) > CAMBIO_RARO ? "Cambio muy grande: revisa si las dos compras son de la misma presentación." : "",
    };
  }).sort((a, b) => b.gasto - a.gasto).slice(0, top);
}

export const precioPorUnidad = (c: Compra) => (c.cantidad > 0 ? r4(c.total / c.cantidad) : null);
export const montoCompra = (c: Compra) => r2(c.total);
