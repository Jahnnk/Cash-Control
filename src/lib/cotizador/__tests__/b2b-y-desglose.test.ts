import { describe, expect, it } from "vitest";
import { accesoB2B, armarLineas, bajoLista, documentoB2B, mensajeB2B, motivoNoExportableB2B, totalB2B, validarB2B, vistaB2B, type EntradaB2B, type FilaB2B, type ProductoB2B } from "../b2b";
import { desglosar } from "../desglose";
import { mensajeCotizacion } from "../mensaje";
import type { PartePublica } from "../vista";

const parte = (nombre: string, unidades: number, ...precios: number[]): PartePublica => ({ nombre, unidades, texto: "", opciones: precios.map((precio, i) => ({ ref: `${nombre}${i}`, nombre: `${nombre} ${i}`, precio })) });
const suma = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

describe("desglosar", () => {
  it("reparte el precio de grupo por precio de carta y suma exacto el total", () => {
    const d = desglosar([parte("Sánguche", 1, 18), parte("bebida", 1, 7, 10), parte("Pie", 1, 6)], 28, 15);
    expect(d.map((l) => l.nombre)).toEqual(["Sánguche 0", "Bebida a elegir", "Pie 0"]);
    expect(suma(d.map((l) => l.unitario))).toBe(28);
    expect(suma(d.map((l) => l.subtotal))).toBe(420);
  });
  it("sin descuento, cada producto sale a su precio de carta", () => {
    expect(desglosar([parte("A", 1, 18), parte("B", 2, 6.5)], 31, 4)).toEqual([
      { nombre: "A 0", cantidad: 4, unitario: 18, subtotal: 72 }, { nombre: "B 0", cantidad: 8, unitario: 6.5, subtotal: 52 },
    ]);
  });
  it("varias unidades por persona que no parten el céntimo: igual cuadra", () => {
    const d = desglosar([parte("Galleta", 2, 3), parte("Alfajor", 2, 4)], 9.99, 7);
    expect(suma(d.map((l) => l.subtotal))).toBe(69.93);
    for (const l of d) expect(suma([l.unitario * l.cantidad])).toBe(l.subtotal);
  });
  it("cuadra siempre: muchos combos y precios", () => {
    for (let k = 1; k <= 400; k++) {
      const partes = Array.from({ length: 1 + (k % 5) }, (_, i) => parte(`P${i}`, 1 + ((k + i) % 3), 2 + ((k * 37 + i * 113) % 1900) / 100));
      const precio = (500 + ((k * 7919) % 4000)) / 100, personas = 1 + (k % 60);
      const d = desglosar(partes, precio, personas);
      expect(suma(d.map((l) => l.subtotal))).toBe(suma([precio * personas]));
      expect(d.every((l) => l.unitario > 0)).toBe(true);
    }
  });
  it("el mensaje detallado agrega las líneas y el completo queda igual", () => {
    const base = { precio: 28, total: 420, lineas: ["Sánguche"], eligen: false, hora: null };
    expect(mensajeCotizacion(base)).not.toContain("Precio de cada producto");
    expect(mensajeCotizacion({ ...base, detalle: [{ nombre: "Sánguche", cantidad: 15, unitario: 28, subtotal: 420 }] })).toContain("• Sánguche: 15 × S/ 28.00 = S/ 420.00");
  });
});

const HOY = "2026-12-28";
const productos: ProductoB2B[] = [{ ref: "A", nombre: "Pan A", categoria: "Panes", precio: 5.6, costo: 1.4 }, { ref: "B", nombre: "Pan B", categoria: "Panes", precio: 10, costo: null }];
const entrada = (x: Partial<EntradaB2B> = {}): EntradaB2B => ({ tipo: "pedido", cliente: "Cliente", ruc: null, contacto: null, entrega: "2027-01-05", lugar: null, items: [{ ref: "A", cantidad: 3, precio: null }], ...x });
const fila = (x: Partial<FilaB2B> = {}): FilaB2B => ({
  id: "x", numero: "COT-ATE-2026-001", tipo: "pedido", cliente: "Cliente", ruc: null, contacto: null, entrega: "2027-01-05", lugar: null,
  lineas: [{ ref: "A", nombre: "Pan A", lista: 5.6, precio: 5.6, cantidad: 3 }], total: 16.8, tasa: 0.15, costos: { A: 1.4 },
  estado: "borrador", aprobacion: null, solicitudNota: null, respuestaNota: null, emitidaEl: HOY, validaHasta: "2027-01-05", condiciones: [], version: 1, creadoPor: "Luis", ...x,
});

describe("cotizador B2B", () => {
  it("entra la dirección y el administrador de Atelier; nadie más", () => {
    expect(accesoB2B({ kind: "full", quien: "jahnn" } as never)).toMatchObject({ verCostos: true, decide: true });
    expect(accesoB2B({ kind: "full", quien: "kelly", finanzas: true } as never)).toMatchObject({ verCostos: true, decide: false });
    expect(accesoB2B({ kind: "admin", sede: 1 } as never)).toMatchObject({ verCostos: false, decide: false });
    expect(accesoB2B({ kind: "admin", sede: 2 } as never)).toBeNull();
    expect(accesoB2B({ kind: "verif", sede: 1 } as never)).toBeNull();
    expect(accesoB2B(null as never)).toBeNull();
  });
  it("valida lo que hace falta en cada tipo", () => {
    expect(validarB2B(entrada(), HOY)).toBeNull();
    expect(validarB2B(entrada({ entrega: "2026-12-27" }), HOY)).toMatch(/ya pasó/);
    expect(validarB2B(entrada({ items: [{ ref: "A", cantidad: 0, precio: null }] }), HOY)).toMatch(/cantidad/);
    expect(validarB2B(entrada({ items: [{ ref: "A", cantidad: 1, precio: 0 }] }), HOY)).toMatch(/mayor a cero/);
    expect(validarB2B(entrada({ ruc: "123" }), HOY)).toMatch(/RUC/);
    expect(validarB2B(entrada({ items: [{ ref: "A", cantidad: 1, precio: null }, { ref: "A", cantidad: 2, precio: null }] }), HOY)).toMatch(/repetido/);
    expect(validarB2B(entrada({ tipo: "lista", entrega: null, items: [{ ref: "A", cantidad: null, precio: null }] }), HOY)).toBeNull();
  });
  it("usa el precio de lista y marca lo que baja de ella", () => {
    const x = armarLineas(entrada({ items: [{ ref: "A", cantidad: 3, precio: null }, { ref: "B", cantidad: 2, precio: 9.5 }] }), productos);
    if (!x.ok) throw new Error(x.error);
    expect(totalB2B(x.lineas)).toBe(35.8);
    expect(bajoLista(x.lineas).map((l) => l.ref)).toEqual(["B"]);
    expect(armarLineas(entrada({ items: [{ ref: "Z", cantidad: 1, precio: null }] }), productos).ok).toBe(false);
  });
  it("bajo la lista no sale sin aprobación", () => {
    const baja = [{ ref: "A", nombre: "Pan A", lista: 5.6, precio: 5, cantidad: 3 }];
    expect(motivoNoExportableB2B(fila(), HOY)).toBeNull();
    expect(motivoNoExportableB2B(fila({ lineas: baja }), HOY)).toMatch(/no está aprobado/);
    expect(motivoNoExportableB2B(fila({ lineas: baja, aprobacion: "aprobada" }), HOY)).toBeNull();
    expect(motivoNoExportableB2B(fila({ estado: "por_aprobar" }), HOY)).toMatch(/por aprobar/i);
  });
  it("el administrador no recibe costos y el cliente no ve la rebaja", () => {
    const f = fila({ lineas: [{ ref: "A", nombre: "Pan A", lista: 5.6, precio: 5, cantidad: 3 }], total: 15, aprobacion: "aprobada" });
    expect(JSON.stringify(vistaB2B(f, HOY, false))).not.toMatch(/costo|margen|interno/i);
    expect(vistaB2B(f, HOY, true).interno?.costoTotal).toBe(4.2);
    expect(vistaB2B(f, HOY, true).interno?.margenTotal).toBeCloseTo(0.72);
    expect(JSON.stringify(documentoB2B(f)) + mensajeB2B(f)).not.toMatch(/5\.60|costo|margen/i);
  });
  it("la lista de precios no lleva cantidades ni total", () => {
    const f = fila({ tipo: "lista", entrega: null, total: null, tasa: null, lineas: [{ ref: "A", nombre: "Pan A", lista: 5.6, precio: 5.6, cantidad: null }] });
    const d = documentoB2B(f);
    expect(d.cifras).toEqual([]);
    expect(d.tabla?.filas).toEqual([["Pan A", "S/ 5.60"]]);
    expect(mensajeB2B(f)).toContain("• Pan A: S/ 5.60");
    expect(vistaB2B(f, HOY, true).interno).toMatchObject({ costoTotal: null, margenTotal: null });
  });
});
