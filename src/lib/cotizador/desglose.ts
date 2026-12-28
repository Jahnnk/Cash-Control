/**
 * Cotizador de grupos · PRECIO DETALLADO POR PRODUCTO (puro). 28-dic-2026, pedido de Jahnn: algunos clientes piden
 * cuánto cuesta cada cosa.
 *
 * El precio por persona ya decidido se reparte entre las partes según su precio de carta (la opción más barata, igual
 * que el precio regular). Cada línea sale YA con el precio de grupo: no se muestra el descuento. Se trabaja en
 * céntimos para que las líneas sumen EXACTO el total de la cotización.
 */

import Decimal from "decimal.js";
import type { PartePublica } from "./vista";
import { nombreEnTexto } from "./mensaje";

export type LineaDetalle = { nombre: string; cantidad: number; unitario: number; subtotal: number };

export function desglosar(partes: PartePublica[], precio: number, personas: number): LineaDetalle[] {
  const objetivo = new Decimal(precio).times(100).round().toNumber();
  const base = partes.map((p) => new Decimal(Math.min(...p.opciones.map((o) => o.precio))));
  const regular = partes.reduce((t, p, i) => t.plus(base[i].times(p.unidades)), new Decimal(0));
  if (partes.length === 0 || regular.lte(0)) return [];
  const lineas = partes.map((p, i) => ({
    nombre: p.opciones.length === 1 ? nombreEnTexto(p.opciones[0].nombre) : `${nombreEnTexto(p.nombre.trim())} a elegir`,
    porPersona: p.unidades,
    centimos: base[i].div(regular).times(objetivo).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber(),
  }));
  // Los céntimos que sobran o faltan por redondear van a UNA línea: la más cara donde entren exactos.
  const sobra = objetivo - lineas.reduce((t, l) => t + l.centimos * l.porPersona, 0);
  if (sobra !== 0) {
    const orden = [...lineas].sort((a, b) => b.centimos - a.centimos);
    const l = orden.find((x) => sobra % x.porPersona === 0);
    if (l) l.centimos += sobra / l.porPersona;
    else {
      // Todas las partes llevan varias unidades y el céntimo no se puede partir: esa línea se cobra por porción.
      const m = orden[0];
      m.centimos = m.centimos * m.porPersona + sobra;
      m.nombre = `${m.nombre} (${m.porPersona} por persona)`;
      m.porPersona = 1;
    }
  }
  return lineas.map((l) => {
    const cantidad = l.porPersona * personas;
    return { nombre: l.nombre, cantidad, unitario: l.centimos / 100, subtotal: (l.centimos * cantidad) / 100 };
  });
}
