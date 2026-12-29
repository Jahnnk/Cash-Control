/**
 * Recetario de cocina desde las recetas del sistema (27-nov-2026; tarjetas desde el 29-dic-2026). Cada receta y
 * sub-receta, de Atelier o de las cafeterías, es una tarjeta: ingredientes, preparación, características del producto
 * final, total de insumos, en qué se usa, empaque y lo que falta confirmar. Con las mismas tarjetas se arma el Word de
 * una receta, el de una sección de la carta y el recetario completo. Lógica pura: el Word lo escribe lib/recetario-word.ts.
 */

import type { DetalleReceta, FichaTecnica } from "@/lib/costos-preparaciones";

export type LineaFicha = { nombre: string; cantidad: string; unidad: string };
/** Un paso: «Mezclar las claras: Colocar…» → título en negrita y texto. Sin «título:», solo texto. */
export type PasoFicha = { titulo: string | null; texto: string };

/** Una receta tal como está guardada, con todas las refs con que otras recetas la nombran. */
export type FuenteReceta = {
  ref: string;
  /** Otras refs de la misma receta: la del Excel que reemplaza, la de la carta, ATR:n. */
  claves: string[];
  nombre: string;
  categoria: string | null;
  tipo: "producto" | "preparacion";
  detalle: DetalleReceta;
  sede: "Atelier" | "Cafeterías";
  archivada: boolean;
};

export type Tarjeta = {
  ref: string;
  clase: "base" | "producto";
  sede: FuenteReceta["sede"];
  seccion: string;
  /** «BASE 06», «PRODUCTO 12»; null si no sale en el recetario completo (archivada o adicional GRAND). */
  codigo: string | null;
  nombre: string;
  lineas: LineaFicha[];
  empaque: string[];
  /** «330 gr», «330 gr + 2 und»; null si no hay nada que sumar. */
  total: string | null;
  rinde: string | null;
  usadoEn: string[];
  /** Refs de las tarjetas que esta receta usa directamente. */
  usa: string[];
  pasos: PasoFicha[];
  caracteristicas: string | null;
  recomendaciones: string | null;
  vidaUtil: string | null;
  almacenamiento: string | null;
  rotulado: string | null;
  porConfirmar: string[];
};

type Ingrediente = DetalleReceta["ingredientes"][number];
const UNIDAD_COCINA: Record<string, string> = { g: "gr", kg: "kg", ml: "ml", l: "lt", und: "und" };
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
/** Notas del sistema que no van a la cocina: «(precio interno sugerido)», «(precio del Excel)». */
const nombreLimpio = (s: string) => s.replace(/\s*\((?:precio interno|precio del excel)[^)]*\)/gi, "").trim();

function cantidadDe(n: number): string {
  const fracciones: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾" };
  return fracciones[String(Math.round(n * 100) / 100)]
    ?? String(n >= 10 ? Math.round(n) : n >= 0.1 ? Math.round(n * 10) / 10 : Math.round(n * 1000) / 1000).replace(".", ",");
}

/** «153.061 g» → «153 gr»; «0.25 und» → «¼ und». La medida de cocina, si la hay, manda. */
export function lineaDe(i: Ingrediente): LineaFicha | null {
  if (!(i.cantidad > 0)) return null; // lo que «se quita» no va en la ficha
  const base = nombreLimpio(i.nombre);
  const nombre = i.uso?.trim() ? `${base} (${i.uso.trim()})` : base;
  if (i.cocina?.trim()) return { nombre, cantidad: i.cocina.trim(), unidad: "" };
  return { nombre, cantidad: cantidadDe(i.cantidad), unidad: UNIDAD_COCINA[i.unidad] ?? i.unidad };
}

/** Empaque: los SKU de packaging (PK…) y los insumos nuevos que por su nombre lo son. */
export const esEmpaque = (i: Pick<Ingrediente, "ref" | "nombre">): boolean =>
  /^PK\d/i.test(i.ref ?? "") || (/^SIS-/i.test(i.ref ?? "") && /^(bolsa|manga|caja|vaso|envase|tapa|bisagra|base de torta|papel|frasco|sticker|etiqueta|cinta)s?\b/i.test(i.nombre.trim()));

/**
 * Lo que se escribe o se pega en «Preparación» → un paso por línea: sin viñetas, numeración ni asteriscos. Si el
 * título viene solo en su línea («Mezclar las claras:»), se junta con la siguiente. «2 huevos…» conserva su 2.
 */
export function pasosDeTexto(texto: string): string[] {
  const out: string[] = [];
  for (const linea of texto.split("\n")) {
    const p = linea.replace(/\*\*/g, "").replace(/^\s*(?:(?:[-–•*·]|\d{1,2}[.)-])\s+)+/, "").replace(/\s+/g, " ").trim();
    if (!p) continue;
    const previo = out[out.length - 1];
    if (previo?.endsWith(":")) out[out.length - 1] = `${previo} ${p}`;
    else out.push(p);
  }
  return out;
}

/** «Mezclar las claras: Colocar…» → título y texto. El título es corto y va antes de los primeros dos puntos. */
export function pasoDe(paso: string): PasoFicha {
  const [limpio] = pasosDeTexto(paso.replace(/\n/g, " "));
  const m = /^([^:]{3,80}):\s+(.+)$/.exec(limpio ?? "");
  return m ? { titulo: m[1].trim(), texto: m[2].trim() } : { titulo: null, texto: limpio ?? "" };
}

/** Lo que le falta a la ficha para estar completa. */
export function porConfirmar(f: FichaTecnica | null | undefined): string[] {
  const falta = (x: string | null | undefined) => !x?.trim();
  return [
    ...(f?.pasos?.length ? [] : ["preparación"]),
    ...(falta(f?.caracteristicas) ? ["características"] : []),
    ...(falta(f?.vidaUtil) ? ["vida útil"] : []),
    ...(falta(f?.almacenamiento) ? ["almacenamiento"] : []),
    ...(falta(f?.rotulado) ? ["rotulado"] : []),
  ];
}

function totalDe(ings: Ingrediente[]): string | null {
  let gramos = 0;
  let und = 0;
  for (const i of ings) {
    if (!(i.cantidad > 0)) continue;
    if (i.unidad === "g" || i.unidad === "ml") gramos += i.cantidad;
    else if (i.unidad === "kg" || i.unidad === "l") gramos += i.cantidad * 1000;
    else und += i.cantidad;
  }
  const partes = [...(gramos > 0 ? [`${cantidadDe(gramos)} gr`] : []), ...(und >= 0.1 || (und > 0 && gramos === 0) ? [`${cantidadDe(und)} und`] : [])];
  return partes.length ? partes.join(" + ") : null;
}

/** Sub-recetas: lo que se costea por kilo y lo que está en una categoría de sub-recetas (merengue, rellenos, «(kg)»). */
const esBase = (f: FuenteReceta) => f.tipo === "preparacion" || /sub-?recetas/i.test(f.categoria ?? "") || /\(kg\)\s*$/i.test(f.nombre);
const esGrand = (f: FuenteReceta) => /^adicional grand$/i.test(f.categoria?.trim() ?? "");

/**
 * Nombre para reconocer una sub-receta que otra receta lleva como insumo suelto (29-dic-2026): «Granola Yayi's» es
 * «Granola Yayi's Kg»; «Pollo al horno 1kg», «Pollo al Horno (kg)». Quita pesos, «Yayi's» y «preparado»; nada más.
 */
const nombreBase = (s: string) => sinTildes(nombreLimpio(s)).replace(/\byayi['’]?s\b/g, " ").replace(/\bpreparad[oa]s?\b/g, " ")
  .replace(/\b\d*[.,]?\d*\s*(?:kg|gr|g|ml|lt|l|und)\b/g, " ").replace(/[^a-z0-9]+/g, "");

const ORDEN_SECCIONES = ["panaderia", "bolleria", "pasteleria", "empanadas", "sanguches", "desayunos", "postres", "bebidas", "adicionales"];
const puesto = (s: string) => { const k = ORDEN_SECCIONES.indexOf(sinTildes(s)); return k < 0 ? 99 : k; };
/** «PANADERÍA» → «Panadería»; las que ya vienen escritas normal no cambian. */
const seccionBonita = (s: string) => (/^nuevos \/ pendientes$/i.test(s) ? "Otras" : s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

/**
 * Todas las recetas como tarjetas, en el orden del recetario: bases (Atelier, cafeterías) y productos por sección. Las
 * archivadas quedan sin código, salvo que una receta vigente las use.
 */
export function armarTarjetas(fuentes: FuenteReceta[]): Tarjeta[] {
  const porClave = new Map<string, FuenteReceta>();
  for (const f of fuentes) for (const k of f.claves) if (!porClave.has(k)) porClave.set(k, f);
  for (const f of fuentes) porClave.set(f.ref, f); // la ref propia manda
  // Lo que va como insumo suelto pero se llama igual que una sub-receta también cuenta como uso (no cambia el costo).
  const basePorNombre = new Map<string, FuenteReceta>();
  for (const f of fuentes) { const n = nombreBase(f.nombre); if (n && esBase(f) && !f.archivada && !basePorNombre.has(n)) basePorNombre.set(n, f); }
  const recetaDe = (i: Ingrediente) => (i.ref ? porClave.get(i.ref) : undefined) ?? (esEmpaque(i) ? undefined : basePorNombre.get(nombreBase(i.nombre)));
  const usaDe = new Map(fuentes.map((f) => [f.ref, [...new Set(
    f.detalle.ingredientes.filter((i) => i.cantidad > 0).map((i) => recetaDe(i)?.ref).filter((r): r is string => !!r && r !== f.ref),
  )]]));

  // Vigentes: las no archivadas y todo lo que ellas usan.
  const vigentes = new Set<string>();
  const marcar = (ref: string) => { if (vigentes.has(ref)) return; vigentes.add(ref); for (const u of usaDe.get(ref) ?? []) marcar(u); };
  for (const f of fuentes) if (!f.archivada) marcar(f.ref);

  const usadoEn = new Map<string, Set<string>>();
  for (const f of fuentes) {
    if (!vigentes.has(f.ref) || esGrand(f)) continue;
    for (const u of usaDe.get(f.ref)!) usadoEn.set(u, (usadoEn.get(u) ?? new Set()).add(f.nombre));
  }

  const tarjetas = fuentes.map((f): Tarjeta => {
    const ings = f.detalle.ingredientes;
    const ficha = f.detalle.ficha;
    const rinde = f.detalle.rendimiento;
    const texto = (s: string | null | undefined) => s?.trim() || null;
    return {
      ref: f.ref, clase: esBase(f) ? "base" : "producto", sede: f.sede,
      seccion: seccionBonita(f.categoria?.trim() || "Otras"), codigo: null, nombre: f.nombre,
      lineas: ings.filter((i) => !esEmpaque(i)).map(lineaDe).filter((l): l is LineaFicha => !!l),
      empaque: ings.filter(esEmpaque).map(lineaDe).filter((l): l is LineaFicha => !!l).map((l) => `${l.nombre} (${`${l.cantidad} ${l.unidad}`.trim()})`),
      total: totalDe(ings.filter((i) => !esEmpaque(i))),
      rinde: f.detalle.panadero ? "1 bandeja o pieza base" : rinde && rinde > 0 && !(f.tipo === "producto" && rinde === 1) ? `${cantidadDe(rinde)} ${f.tipo === "producto" ? "und" : "kg"}` : null,
      usadoEn: [...(usadoEn.get(f.ref) ?? [])].sort((a, b) => a.localeCompare(b, "es")),
      usa: usaDe.get(f.ref)!,
      pasos: (ficha?.pasos ?? []).map(pasoDe).filter((p) => p.texto),
      caracteristicas: texto(ficha?.caracteristicas), recomendaciones: texto(ficha?.recomendaciones),
      vidaUtil: texto(ficha?.vidaUtil), almacenamiento: texto(ficha?.almacenamiento), rotulado: texto(ficha?.rotulado),
      porConfirmar: porConfirmar(ficha),
    };
  });
  tarjetas.sort((a, b) =>
    (a.clase === b.clase ? 0 : a.clase === "base" ? -1 : 1)
    || (a.sede === b.sede ? 0 : a.sede === "Atelier" ? -1 : 1)
    || (a.clase === "base" ? 0 : puesto(a.seccion) - puesto(b.seccion) || a.seccion.localeCompare(b.seccion, "es"))
    || a.nombre.localeCompare(b.nombre, "es"));

  const porRef = new Map(fuentes.map((f) => [f.ref, f]));
  const n = { base: 0, producto: 0 };
  for (const t of tarjetas) {
    if (!vigentes.has(t.ref) || esGrand(porRef.get(t.ref)!)) continue;
    n[t.clase]++;
    t.codigo = `${t.clase === "base" ? "BASE" : "PRODUCTO"} ${String(n[t.clase]).padStart(2, "0")}`;
  }
  return tarjetas;
}

/** La tarjeta de una receta, por su ref o por cualquiera de sus otras refs. */
export function buscarTarjeta(fuentes: FuenteReceta[], todas: Tarjeta[], ref: string): Tarjeta | null {
  const propia = (fuentes.find((f) => f.ref === ref) ?? fuentes.find((f) => f.claves.includes(ref)))?.ref;
  return todas.find((t) => t.ref === propia) ?? null;
}

/** El recetario completo: todo lo que tiene código. */
export const tarjetasCompletas = (todas: Tarjeta[]): Tarjeta[] => todas.filter((t) => t.codigo);

/** Una sección de la carta de las cafeterías: primero las bases que usa (una vez cada una) y luego sus productos. */
export function tarjetasDeSeccion(todas: Tarjeta[], seccion: string): Tarjeta[] {
  const porRef = new Map(todas.map((t) => [t.ref, t]));
  const productos = todas.filter((t) => t.codigo && t.clase === "producto" && t.sede === "Cafeterías" && sinTildes(t.seccion) === sinTildes(seccion));
  const refs = new Set<string>();
  const seguir = (t: Tarjeta) => { for (const u of t.usa) { if (refs.has(u)) continue; refs.add(u); const x = porRef.get(u); if (x) seguir(x); } };
  productos.forEach(seguir);
  // Lo que Atelier manda ya hecho (panes, cakes) no se prepara en la cafetería: solo sus propias bases.
  const bases = todas.filter((t) => refs.has(t.ref) && t.clase === "base" && t.sede === "Cafeterías");
  return [...bases, ...productos];
}
