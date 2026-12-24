/**
 * Reportes anuales (Grupo → Reportes, dic-2026) · TIPOS y utilidades compartidas.
 *
 * Un solo Excel con todo lo que Cash Control sabe, para la reunión anual de socios. No calcula nada que el sistema ya
 * calcule: lee con las mismas funciones de las pantallas (seis cifras, venta oficial, carta, objetivos) y lo escribe fila
 * por fila. Si un dato falta, la celda queda vacía o dice «No disponible»; nunca se estima.
 */

export const SEDES = [{ id: 1, nombre: "Atelier" }, { id: 2, nombre: "Fonavi" }, { id: 3, nombre: "Centro" }] as const;
export const nombreSede = (id: number | null) => SEDES.find((s) => s.id === id)?.nombre ?? "";
export const NO_DISPONIBLE = "No disponible";

/** Meses del plan que se presenta a los socios (fijos: la hoja 9 no sigue al filtro de meses). */
export const MESES_PLAN = ["2027-01", "2027-02", "2027-03"];
/** Desde cuándo se compara el precio de los insumos. */
export const INICIO_PRECIOS = "2026-04";

export type Filtro = { /** null = las tres sedes. */ sede: number | null; desde: string; hasta: string };

/** Qué hojas puede recibir quien descarga. */
export type Permisos = { planilla: boolean; cajaDeudas: boolean; metas: boolean };

export type Celda = string | number | null;
/** `fecha` = AAAA-MM-DD (se escribe como fecha); `pct` = fracción (0.2 = 20%). */
export type TipoColumna = "texto" | "monto" | "precio" | "numero" | "pct" | "fecha";
export type Columna = { titulo: string; tipo: TipoColumna; ancho?: number };

export type ClaveReporte =
  | "ventas" | "productos" | "gastos" | "resultado" | "compras" | "precios" | "costos" | "planilla" | "metas" | "caja" | "control";
export type Estado = "Completo" | "Incompleto" | "Sin datos" | "Sin permiso";
export type EstadoReporte = { clave: ClaveReporte; nombre: string; estado: Estado; motivo: string };

export type Hoja = {
  nombre: string;
  clave: ClaveReporte;
  columnas: Columna[];
  filas: Celda[][];
  /** De qué tablas sale (para Léeme). */
  origen: string;
  /** Columna (índice) con la fecha o el mes, para decir desde y hasta cuándo hay datos. */
  columnaFecha: number | null;
  observaciones: string[];
};

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const r4 = (n: number) => Math.round(n * 10000) / 10000;
/** Suma en céntimos: con miles de filas, sumar decimales arrastra errores de coma flotante. */
export const sumar = (xs: number[]) => xs.reduce((t, x) => t + Math.round(x * 100), 0) / 100;
export const soles = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
