import { describe, expect, it } from "vitest";
import { armarCarta, armarLinea, veredictoDe, type MenuCarta, type ProductoEnCarta } from "./carta-menu";

const menu = (m: Partial<MenuCarta> = {}): MenuCarta => ({
  situacion: "ubicado", cuadrante: "estrella", unidadesSemana: 10, gananciaMes: 300, ventaMes: 600, tendencia: null, ...m,
});
const prod = (p: Partial<ProductoEnCarta> = {}): ProductoEnCarta => ({
  ref: "CF-001", nombre: "Producto", seccion: "Sánguches", origen: "Cafetería", enCarta: true, precio: 20, costoInsumos: 5, retirado: false, vendido: true, parteAtelier: 0, ...p,
});

describe("veredictoDe", () => {
  it("sin costo = falta receta, aunque se venda", () => {
    expect(veredictoDe(null, menu())).toBe("sin-receta");
  });
  it("espera la matriz antes de juzgar", () => {
    expect(veredictoDe("holgado", undefined)).toBe("esperando");
  });
  it("sin ventas, acompañamiento y en prueba", () => {
    expect(veredictoDe("holgado", null)).toBe("sin-ventas");
    expect(veredictoDe("pasa", null, true)).toBe("acompana");
    expect(veredictoDe("holgado", menu({ situacion: "fuera", cuadrante: null }))).toBe("sin-ventas");
    expect(veredictoDe("pasa", menu({ situacion: "prueba", cuadrante: null }))).toBe("prueba");
  });
  it("pasa la meta: sube si se vende bien, revisa la receta si no", () => {
    expect(veredictoDe("pasa", menu({ cuadrante: "estrella" }))).toBe("subir");
    expect(veredictoDe("pasa", menu({ cuadrante: "vaca" }))).toBe("subir");
    expect(veredictoDe("pasa", menu({ cuadrante: "interrogante" }))).toBe("costo");
    expect(veredictoDe("pasa", menu({ cuadrante: "perro" }))).toBe("costo");
  });
  it("en la meta: la matriz decide", () => {
    expect(veredictoDe("en-meta", menu({ cuadrante: "estrella" }))).toBe("cuidar");
    expect(veredictoDe("holgado", menu({ cuadrante: "vaca" }))).toBe("mantener");
    expect(veredictoDe("holgado", menu({ cuadrante: "interrogante" }))).toBe("impulsar");
    expect(veredictoDe("holgado", menu({ cuadrante: "perro" }))).toBe("sacar");
  });
});

describe("armarLinea", () => {
  it("cafetería: meta 30%; la subida de esta ronda respeta el tope y lo que dejaría al mes", () => {
    // 7 / 20 = 35% > 30% → la meta pide 7 / 0.30 = 23.33 → 23.50; esta ronda: +8% (riesgo medio) → 21.
    const l = armarLinea(prod({ costoInsumos: 7 }), menu({ cuadrante: "estrella", unidadesSemana: 7 }));
    expect(l.costoPct).toBe(35);
    expect(l.metaPct).toBe(30);
    expect(l.veredicto).toBe("subir");
    expect(l.precioMeta).toBe(23.5);
    expect(l.precioSugerido).toBe(21);
    expect(l.extraMes).toBe(30); // 1 × 7 por semana × 30/7
  });
  it("si la meta pide menos que el tope, sube solo hasta la meta", () => {
    const l = armarLinea(prod({ precio: 20, costoInsumos: 6.1 }), menu({ cuadrante: "vaca" }));
    expect(l.precioMeta).toBe(20.5);
    expect(l.precioSugerido).toBe(20.5);
  });
  it("paso demasiado grande para una ronda: sin precio sugerido", () => {
    // Cookie de S/ 2: el paso mínimo (0.50) es +25%.
    const l = armarLinea(prod({ ref: "AT-1", origen: "Atelier", nombre: "Cookie", precio: 2, costoInsumos: 0.6 }), menu({ cuadrante: "vaca" }));
    expect(l.veredicto).toBe("subir");
    expect(l.precioSugerido).toBeNull();
    expect(l.extraMes).toBeNull();
  });
  it("Atelier: meta 22%", () => {
    const l = armarLinea(prod({ ref: "AT-010", origen: "Atelier", precio: 10, costoInsumos: 2.5 }), menu());
    expect(l.metaPct).toBe(22);
    expect(l.frente).toBe("pasa");
  });
  it("torta de Atelier porcionada en la cafetería: meta 55% sobre el precio interno", () => {
    const l = armarLinea(prod({ precio: 12, costoInsumos: 6.82, parteAtelier: 1 }), menu());
    expect(l.viaInterno).toBe(true);
    expect(l.metaPct).toBe(55);
    expect(l.frente).toBe("pasa"); // 56.8%
    expect(l.precioMeta).toBe(12.5);
  });
  it("sin precio de meta si el de hoy ya alcanza", () => {
    const l = armarLinea(prod({ costoInsumos: 3 }), menu());
    expect(l.precioMeta).toBeNull();
    expect(l.extraMes).toBeNull();
  });
});

describe("armarCarta", () => {
  it("ordena como la carta impresa, deja fuera lo retirado y aparta el exhibidor", () => {
    const productos = [
      prod({ ref: "a", nombre: "Latte", seccion: "Café Caliente" }),
      prod({ ref: "b", nombre: "Tostadas", seccion: "Desayunos" }),
      prod({ ref: "c", nombre: "Retirado", seccion: "Desayunos", retirado: true }),
      prod({ ref: "d", nombre: "Pan 1 Kg", seccion: null, enCarta: false }),
      prod({ ref: "e", nombre: "Frío", seccion: "Café Fríos", vendido: false }),
    ];
    const { secciones, fuera, resumen } = armarCarta(productos, new Map([["a", menu()], ["b", menu({ cuadrante: "perro" })]]));
    expect(secciones.map((s) => s.titulo)).toEqual(["Desayunos", "Café Caliente", "Cafés Fríos"]);
    expect(secciones[0].lineas.map((l) => l.ref)).toEqual(["b"]);
    expect(fuera.map((l) => l.ref)).toEqual(["d"]);
    expect(resumen.productos).toBe(3);
    expect(resumen.porVeredicto.sacar).toBe(1);
    expect(resumen.porVeredicto["sin-ventas"]).toBe(1);
    expect(resumen.costoPctVendido).toBe(25); // 5 / 20 en los dos con ventas
  });
  it("dentro de cada sección manda el orden guardado; las demás siguen por nombre", () => {
    const ps = [["a", "Americano", "Café Caliente"], ["b", "Latte", "Café Caliente"], ["c", "Yayis", "Desayunos"], ["d", "Rústico", "Desayunos"]]
      .map(([ref, nombre, seccion]) => prod({ ref, nombre, seccion }));
    const refs = armarCarta(ps, undefined, { "Café Caliente": ["b", "a"] }).secciones.map((s) => s.lineas.map((l) => l.ref));
    expect(refs).toEqual([["d", "c"], ["b", "a"]]);
  });
  it("mientras no llegan las ventas, nadie tiene veredicto de ventas", () => {
    const { resumen } = armarCarta([prod()], undefined);
    expect(resumen.porVeredicto.esperando).toBe(1);
  });
});
