/**
 * Costos de preparaciones de Atelier · MOTOR (puro).
 *
 * Pedido de Jahnn (23-sep-2026): "cuando mi administrador de Atelier quiere
 * hacer el reporte de mermas no tiene el costo de las preparaciones… si
 * coloca en mermas 70 cookies XL, que el sistema genere automáticamente el
 * costo en insumos".
 *
 * La fuente es el Excel maestro "Pricing Yayis_v…xlsx" (Dropbox › Grupo ›
 * Finanzas › Costos & Pricing). De ahí salen tres listas:
 *
 *   · PRODUCTOS — hoja PRICING, filas de origen Atelier y Vigente = "Sí".
 *     Columna "Costo insumos Atelier" (G): costo por unidad (o por kg si la
 *     unidad del producto es kg). Es la tabla curada de Jahnn: manda.
 *   · PREPARACIONES — hoja "ATE · Sub-Recetas", fila "Costo por 1 KG" de cada
 *     bloque (frostings, cremas, masas…). Se registran en g o kg.
 *   · INSUMOS — hoja "ATE · Insumos", columna "Costo por Peso (g,ml)": el
 *     costo por gramo / ml / unidad del insumo crudo (sin las secciones de
 *     sub-recetas y panes, que ya están arriba).
 *
 * La lectura del Excel vive en lib/costos-preparaciones-excel.ts (aparte,
 * para no cargar la librería de Excel en el panel de la administradora).
 *
 * Todo el costo se guarda por UNIDAD BASE (und, kg o l); el registro de la
 * merma puede venir en g o ml y se convierte (costoPorUnidadRegistrada).
 */

/**
 * Clave para comparar nombres: sin tildes, mayúsculas ni el "(kg)" / " kg"
 * del final ("Crema Pastelera (kg)" = "Crema Pastelera").
 */
export function claveNombre(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim()
    .replace(/\(kg\)$/, "").replace(/ kg$/, "").trim()
    .replace(/cheescake/g, "cheesecake"); // así está escrito en algunas filas del Excel
}

import type { PrecioInsumo } from "@/lib/productos/insumos-precios";
import type { CostoCarta } from "@/lib/productos/costos-carta";

export type TipoCosto = "producto" | "preparacion" | "insumo";
export type UnidadBase = "und" | "kg" | "l";

export type CostoPreparacion = {
  /** ID del Excel: AT-049 (PRICING), SKU del insumo, o "SUB:<nombre>". */
  ref: string;
  tipo: TipoCosto;
  nombre: string;
  categoria: string | null;
  unidad: UnidadBase;
  /** Costo en insumos por unidad base (S/ por und, por kg o por litro). */
  costo: number;
  /**
   * La receta detrás del costo, cuando se conoce: la del Excel (para abrirla
   * y modificarla) o la creada en el sistema (ver lib/recetas.ts).
   */
  detalle?: DetalleReceta | null;
  /** "sistema" = receta creada o modificada en Grupo → Recetas. */
  origen?: "excel" | "sistema";
  /** Solo recetas del sistema: su id y el ítem del Excel que reemplazan. */
  recetaId?: number;
  reemplaza?: string | null;
};

export type Ingrediente = {
  /** Ítem de la lista (insumo, preparación o producto); null = sin enlazar. */
  ref: string | null;
  nombre: string;
  /** g, kg, ml, l o und. */
  unidad: string;
  cantidad: number;
  /** Solo en recetas «% panadero»: el % sobre la harina; la cantidad sale de él (lib/recetas-panadero.ts). */
  pct?: number | null;
  /** Solo en recetas conectadas con Producción: el id del insumo allá (Agua 1 y Agua 2 son el mismo insumo aquí). */
  prod?: number | null;
  /** Cómo se mide en cocina, para el recetario (27-nov-2026): «4 líneas», «2 rebanadas», «c/n». El costo usa la cantidad. */
  cocina?: string | null;
  /**
   * Para qué se usa, cuando el mismo insumo va en dos filas (22-dic-2026, ají de gallina: ajo para la sartén y ajo para
   * la olla). La hoja de Producción lo muestra en renglones separados; el costo y el stock no cambian.
   */
  uso?: string | null;
  /** Gramos que pesa 1 cucharadita: la hoja de Producción muestra cucharaditas en vez de gramos. El costo usa la cantidad. */
  cdta?: number | null;
};

/** Lo que la receta necesita para salir en el recetario de cocina (fichas técnicas, 27-nov-2026). No toca el costo. */
export type FichaTecnica = {
  /** Pasos de preparación, en orden. */
  pasos?: string[];
  /** Cómo debe quedar el producto final: textura, color, brillo (29-dic-2026). */
  caracteristicas?: string | null;
  recomendaciones?: string | null;
  vidaUtil?: string | null;
  almacenamiento?: string | null;
  rotulado?: string | null;
};

export type DetalleReceta = {
  /**
   * Productos: unidades que salen de la receta. Preparaciones: kg que salen,
   * o null = el peso de la mezcla menos la merma (ver lib/recetas.ts).
   */
  rendimiento: number | null;
  /** Merma de preparación, 0 a 0.95 (0.02 = 2%). */
  merma: number;
  ingredientes: Ingrediente[];
  /**
   * Panes y focaccias (26-nov-2026): la receta se escribe en % panadero y el peso de masa de UNA bandeja; los gramos
   * salen solos. Las cantidades de `ingredientes` son las de 1 bandeja. null/ausente = receta normal.
   */
  /**
   * Nombres con que este producto se vende en Byte, cuando no se parecen al nombre de la receta (26-nov-2026: el
   * «Pan de Hamburguesa Pequeño» de 70 g se llama «P- PAN DE HAMBURGUESA 80G» en Byte). Mandan sobre el enlace por nombre.
   */
  byte?: string[];
  /**
   * Bebida de cafetería que también se vende para llevar (27-nov-2026): en mesa va en vaso de vidrio (sin costo); para
   * llevar suma el vaso de plástico (350 ml; el GRAND, 500 ml). La receta no lleva el vaso: lo suma la ruta de precios.
   */
  paraLlevar?: boolean;
  /** Pasos, recomendaciones y vida útil para el recetario (27-nov-2026). */
  ficha?: FichaTecnica;
  /**
   * Recetas en GRAMOS conectadas con Producción (21-dic-2026, croissant): id de la receta allá. Producción copia los
   * gramos de cada insumo (los de un producto, divididos por su rendimiento). Las de «% panadero» usan
   * `panadero.produccion`. null/ausente = sin conectar.
   */
  produccion?: number | null;
  panadero?: {
    pesoMasa: number;
    piezas: number | null;
    /**
     * Id de la receta en la app de Producción que copia esta (peso y %), o varios si allá la misma masa está en
     * varias recetas (Pan de Hamburguesa y Mini Hamburguesa). null/ausente = sin conectar.
     */
    produccion?: number | number[] | null;
  } | null;
};

export type LecturaPricing = {
  items: CostoPreparacion[];
  /** Lo que se dejó fuera y por qué (para que Jahnn lo vea al subir). */
  avisos: string[];
  /** Productos con receta en las hojas de producción pero sin fila en PRICING (entran igual). */
  sinPricing?: string[];
  /**
   * Costo y precio de carta de las cafeterías (hoja PRICING, "Costo para
   * cafetería" y "Precio público carta"): la rentabilidad de "Candidatos a
   * reemplazo" en Grupo → Productos.
   */
  carta?: CostoCarta[];
  /** Precio de compra de cada insumo (hojas ATE y CAF · Insumos): el historial de precios (18-nov-2026). */
  precios?: PrecioInsumo[];
};

export type ResumenPricing = {
  archivo: string;
  conteos: Record<TipoCosto, number>;
  /** Algunos ítems conocidos para que Jahnn reconozca los números. */
  ejemplos: CostoPreparacion[];
  avisos: string[];
  sinPricing: string[];
};

const CONOCIDOS = ["Cookie XL", "Empanada de Lomito", "Frosting de Chocolate", "Crema Pastelera (kg)", "Mantequilla sin sal"];

export function resumirPricing(archivo: string, { items, avisos, sinPricing }: LecturaPricing): ResumenPricing {
  const conteos: Record<TipoCosto, number> = { producto: 0, preparacion: 0, insumo: 0 };
  for (const i of items) conteos[i.tipo]++;
  const ejemplos = CONOCIDOS.map((n) => items.find((i) => i.nombre === n)).filter((i): i is CostoPreparacion => !!i);
  return { archivo, conteos, ejemplos, avisos, sinPricing: sinPricing ?? [] };
}

/* ── Registro de la merma ─────────────────────────────────────────────── */

/** En qué unidades se puede registrar cada unidad base. */
export const UNIDADES_REGISTRO: Record<UnidadBase, string[]> = {
  und: ["und"],
  kg: ["g", "kg"],
  l: ["ml", "l"],
};

const FACTOR: Record<string, number> = { und: 1, kg: 1, g: 0.001, l: 1, ml: 0.001 };

/**
 * Costo por la unidad en que se registra la merma. null si la unidad no es
 * compatible (ej. registrar en "g" algo que se costea por unidad).
 */
export function costoPorUnidadRegistrada(item: Pick<CostoPreparacion, "unidad" | "costo">, unidadRegistro: string): number | null {
  if (!UNIDADES_REGISTRO[item.unidad].includes(unidadRegistro)) return null;
  return item.costo * FACTOR[unidadRegistro];
}

/** Unidad sugerida al elegir un ítem: las preparaciones se pesan en gramos. */
export function unidadSugerida(item: Pick<CostoPreparacion, "unidad">): string {
  return item.unidad === "kg" ? "g" : item.unidad === "l" ? "ml" : "und";
}
