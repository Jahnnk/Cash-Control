/** Recetario de cocina: tarjetas con bases, usos, totales, empaque, pasos con título y lo que falta. Datos inventados. */
import { describe, it, expect } from "vitest";
import { armarTarjetas, buscarTarjeta, lineaDe, pasoDe, pasosDeTexto, porConfirmar, tarjetasCompletas, tarjetasDeSeccion, type FuenteReceta } from "../recetario";
import { recetarioWord, recetaWord } from "../recetario-word";
import type { DetalleReceta } from "../costos-preparaciones";

type Ing = { ref: string | null; nombre: string; cantidad: number; unidad?: string; cocina?: string };
const f = (ref: string, nombre: string, tipo: FuenteReceta["tipo"], categoria: string, ings: Ing[], o: Partial<FuenteReceta> & { ficha?: DetalleReceta["ficha"] } = {}): FuenteReceta => {
  const { ficha, ...resto } = o;
  return {
    ref, claves: [ref], nombre, tipo, categoria, sede: "Cafeterías", archivada: false,
    detalle: { rendimiento: 1, merma: 0, ingredientes: ings.map((i) => ({ unidad: "g", ...i })), ...(ficha ? { ficha } : {}) }, ...resto,
  };
};

const fuentes = [
  f("REC:1", "Zeta", "producto", "Bebidas", [{ ref: "REC:3", nombre: "Base", cantidad: 30.612, cocina: "4 líneas" }, { ref: "X2", nombre: "Pan", cantidad: 0.25, unidad: "und" }, { ref: "X3", nombre: "Leche", cantidad: -153 }]),
  f("REC:2", "Salsa", "preparacion", "Sub-recetas", [{ ref: "X1", nombre: "Tomate", cantidad: 500 }, { ref: "PK9", nombre: "Manga", cantidad: 1, unidad: "und" }], { archivada: true }),
  f("REC:3", "Base", "preparacion", "Sub-recetas", [{ ref: "AT-9", nombre: "Salsa (precio interno sugerido)", cantidad: 100 }]),
  f("REC:4", "Alfa", "producto", "Bebidas", [{ ref: "X4", nombre: "Agua", cantidad: 200, unidad: "ml" }], { ficha: { pasos: ["Servir: Con hielo."] } }),
  f("REC:5", "Archivado", "producto", "Bebidas", [{ ref: "X4", nombre: "Agua", cantidad: 1 }], { archivada: true }),
  f("REC:6", "GRAND: Alfa", "producto", "Adicional GRAND", [{ ref: "REC:3", nombre: "Base", cantidad: 5 }]),
  f("REC:7", "Pan", "producto", "PANADERÍA", [{ ref: "X1", nombre: "Harina", cantidad: 1, unidad: "kg" }], { sede: "Atelier" }),
];
fuentes[1].claves.push("AT-9");

describe("armarTarjetas", () => {
  const todas = armarTarjetas(fuentes);
  const de = (n: string) => todas.find((t) => t.nombre === n)!;
  it("bases primero; productos de Atelier y luego cafeterías; sin archivadas ni GRAND, salvo la archivada que se usa", () => {
    expect(tarjetasCompletas(todas).map((t) => `${t.codigo} ${t.nombre}`)).toEqual(["BASE 01 Base", "BASE 02 Salsa", "PRODUCTO 01 Pan", "PRODUCTO 02 Alfa", "PRODUCTO 03 Zeta"]);
    expect(de("Archivado").codigo).toBeNull();
    expect(de("Pan").seccion).toBe("Panadería");
  });
  it("dice en qué se usa, también por la otra ref de la receta, y no cuenta los GRAND", () => {
    expect(de("Salsa").usadoEn).toEqual(["Base"]);
    expect(de("Base").usadoEn).toEqual(["Zeta"]);
  });
  it("reconoce la sub-receta que va como insumo suelto con el mismo nombre, y no una parecida", () => {
    const xs = armarTarjetas([
      f("REC:1", "Granola Yayi's Kg", "producto", "Insumos / subrecetas", [{ ref: "A1", nombre: "Avena", cantidad: 5 }]),
      f("REC:2", "Carne Asada - Roastbeef", "preparacion", "Sub-recetas", [{ ref: "A2", nombre: "Carne", cantidad: 5 }]),
      f("REC:3", "Bowl", "producto", "Desayunos", [{ ref: "VA1", nombre: "Granola Yayi's", cantidad: 30 }]),
      f("REC:4", "Sánguche", "producto", "Sánguches", [{ ref: "VA2", nombre: "Carne Asada Yayi's (Roast Beef)", cantidad: 90 }, { ref: "VA3", nombre: "Granola de chocolate", cantidad: 1 }]),
    ]);
    expect(xs.filter((t) => t.clase === "base").map((t) => [t.nombre, t.usadoEn])).toEqual([["Carne Asada - Roastbeef", ["Sánguche"]], ["Granola Yayi's Kg", ["Bowl"]]]);
  });
  it("el empaque va aparte y no suma en el total", () => {
    expect(de("Salsa")).toMatchObject({ total: "500 gr", empaque: ["Manga (1 und)"], lineas: [{ nombre: "Tomate", cantidad: "500", unidad: "gr" }] });
  });
  it("medida de cocina manda, fracciones legibles, sin notas del sistema ni lo que se quita", () => {
    expect(de("Zeta").lineas).toEqual([{ nombre: "Base", cantidad: "4 líneas", unidad: "" }, { nombre: "Pan", cantidad: "¼", unidad: "und" }]);
    expect(de("Base").lineas[0].nombre).toBe("Salsa");
    expect(lineaDe({ ref: null, nombre: "a", unidad: "g", cantidad: 153.061 })?.cantidad).toBe("153");
    expect(lineaDe({ ref: null, nombre: "b", unidad: "und", cantidad: 0.02 })?.cantidad).toBe("0,02");
  });
  it("una sección trae sus bases una sola vez y luego sus productos", () => {
    expect(tarjetasDeSeccion(todas, "bebidas").map((t) => t.nombre)).toEqual(["Base", "Salsa", "Alfa", "Zeta"]);
  });
  it("encuentra la tarjeta por su ref o por la otra ref de la receta", () => {
    expect(buscarTarjeta(fuentes, todas, "REC:4")?.nombre).toBe("Alfa");
    expect(buscarTarjeta(fuentes, todas, "AT-9")?.nombre).toBe("Salsa");
    expect(buscarTarjeta(fuentes, todas, "NO")).toBeNull();
  });
  it("genera los Word", async () => {
    expect((await recetaWord(de("Alfa"), "01-01-2030")).subarray(0, 2).toString()).toBe("PK");
    expect((await recetarioWord({ titulo: "completo", subtitulo: "x", codigo: "FT" }, tarjetasCompletas(todas), "01-01-2030")).length).toBeGreaterThan(5000);
  });
});

describe("preparación", () => {
  it("limpia lo pegado: numeración, viñetas y asteriscos; une el título suelto; no toca «2 huevos» ni «1.5 kg»", () => {
    expect(pasosDeTexto("1. **Mezclar:** Todo.\n\n- Batir:\nFuerte.\n2 huevos se agregan al final\n1.5 kg de harina\n3) Hornear")).toEqual([
      "Mezclar: Todo.", "Batir: Fuerte.", "2 huevos se agregan al final", "1.5 kg de harina", "Hornear",
    ]);
  });
  it("separa el título del texto", () => {
    expect(pasoDe("Batir: A velocidad alta: 5 min.")).toEqual({ titulo: "Batir", texto: "A velocidad alta: 5 min." });
    expect(pasoDe("Servir frío")).toEqual({ titulo: null, texto: "Servir frío" });
  });
  it("lista lo que falta confirmar", () => {
    expect(porConfirmar(null)).toEqual(["preparación", "características", "vida útil", "almacenamiento", "rotulado"]);
    expect(porConfirmar({ pasos: ["x"], caracteristicas: "a", vidaUtil: "2 días" })).toEqual(["almacenamiento", "rotulado"]);
  });
});
