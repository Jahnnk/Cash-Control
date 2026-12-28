/**
 * Permisos del cotizador probados en el SERVIDOR (las actions de verdad, con la base simulada y cifras inventadas).
 * La regla más importante: ninguna respuesta a la administradora, ni el mensaje, ni el Word, ni el PDF llevan costos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionRole } from "@/lib/session-access";
import type { FilaCotizacion } from "@/lib/cotizador/vista";
import type { DatosGuardar, ProductoCotizador } from "@/lib/cotizador/sql";

const m = vi.hoisted(() => ({ role: null as unknown, filas: new Map<string, unknown>(), sinTabla: false, escrituras: [] as string[] }));
vi.mock("@/lib/session-access", () => ({ getSessionRole: async () => m.role }));
vi.mock("@/lib/utils", () => ({ getToday: () => "2026-12-27" }));
vi.mock("@neondatabase/serverless", () => ({
  neon: () => async (q: TemplateStringsArray, ...v: unknown[]) => {
    const s = q.join("?");
    if (!/UPDATE cotizaciones/.test(s)) { m.escrituras.push(s); return []; }
    const f = [...m.filas.values()].find((x) => v.includes((x as FilaCotizacion).id)) as FilaCotizacion | undefined;
    if (!f || !v.includes(f.version)) return [];
    f.version++;
    if (/aprobacion = \?/.test(s)) Object.assign(f, { estado: "borrador", aprobacion: v[0] });
    else if (/estado = 'aceptada'/.test(s)) Object.assign(f, { estado: "aceptada", elecciones: JSON.parse(String(v[0])) });
    else f.estado = v[0] as FilaCotizacion["estado"];
    return [{ id: f.id }];
  },
}));
// Costos «delatores»: si alguno aparece en una respuesta, se nota.
const PRODUCTOS: ProductoCotizador[] = [
  { ref: "P1", nombre: "Sánguche de Prueba", seccion: "Sánguches", precio: 18, costo: 5.4321, temporada: null, insumos: [{ nombre: "INSUMO-SECRETO", fecha: "2026-06-01" }] },
  { ref: "B1", nombre: "Jugo de Prueba", seccion: "Jugos", precio: 6, costo: 1.2345, temporada: null, insumos: [] },
  { ref: "D1", nombre: "Postre de Prueba", seccion: "Postres", precio: 9, costo: 6.6543, temporada: null, insumos: [] },
  { ref: "S1", nombre: "Producto Nuevo", seccion: "Postres", precio: 5, costo: null, temporada: null, insumos: [] },
];
vi.mock("@/lib/cotizador/sql", async (orig) => ({
  ...(await orig<typeof import("@/lib/cotizador/sql")>()),
  leerProductos: async () => PRODUCTOS,
  productosParaCalcular: async () => PRODUCTOS,
  leerAjustes: async () => {
    if (m.sinTabla) throw Object.assign(new Error('relation "cotizador_config" does not exist'), { code: "42P01" });
    const { CONFIG_INICIAL } = await import("@/lib/cotizador/config");
    return { config: { ...CONFIG_INICIAL, margenMinimo: 41.37 }, tasas: [{ desde: "2026-01-01", tasa: 0.105 }] };
  },
  listarCotizaciones: async (_: unknown, sedes: number[]) => [...m.filas.values()].filter((f) => sedes.includes((f as FilaCotizacion).businessId)),
  leerCotizacion: async (_: unknown, id: string, sedes: number[]) => { const f = m.filas.get(id) as FilaCotizacion | undefined; return f && sedes.includes(f.businessId) ? f : null; },
  crearCotizacion: async (_: unknown, d: DatosGuardar) => {
    const id = `id-${m.filas.size + 1}`;
    m.filas.set(id, { ...d, id, numero: `COT-X-2026-00${m.filas.size + 1}`, aprobacion: d.aprobada ? "aprobada" : null, respuestaNota: null, elecciones: null, version: 1, creadoPor: d.firma });
    return id;
  },
  eliminarFila: async (_: unknown, id: string, version: number) => (m.filas.get(id) as FilaCotizacion).version === version && m.filas.delete(id),
  actualizarCotizacion: async (_: unknown, id: string, version: number, _s: number[], d: DatosGuardar) => {
    const f = m.filas.get(id) as FilaCotizacion;
    if (f.version !== version) return false;
    m.filas.set(id, { ...f, ...d, aprobacion: d.aprobada ? "aprobada" : null, version: version + 1 });
    return true;
  },
}));

import * as acc from "./cotizador";
import { GET } from "@/app/api/cotizaciones/[id]/route";

const JAHNN: SessionRole = { kind: "full", quien: "jahnn" };
const KELLY: SessionRole = { kind: "full", quien: "kelly", finanzas: true, nombre: "Kelly" };
const FONAVI: SessionRole = { kind: "admin", sede: 2, nombre: "Admin Fonavi" };
const CENTRO: SessionRole = { kind: "admin", sede: 3 };
const como = (r: SessionRole) => { m.role = r; };
const PARTES = [{ nombre: "Principal", unidades: 1, refs: ["P1"] }, { nombre: "Bebida", unidades: 1, refs: ["B1"] }, { nombre: "Postre", unidades: 1, refs: ["D1"] }];
const BASE = { sede: "fonavi", cliente: "Cliente Uno", contacto: null, fechaEvento: "2026-12-28", hora: null, personas: 15, partes: PARTES, precio: null as number | null };
// Costo 13.3209 → mínimo 13.3209 ÷ 0.5863 × 1.105 = 25.11 → 26. Regular 33 → sugerido 30.
const DELATORES = ["5.4321", "1.2345", "6.6543", "13.3209", "41.37", "INSUMO-SECRETO", "interno", "costoM", "queda", "margen"];
const limpio = (x: unknown) => { const s = typeof x === "string" ? x : JSON.stringify(x); for (const d of DELATORES) expect(s, d).not.toContain(d); };
async function crear(r: SessionRole, x: Partial<Parameters<typeof acc.guardarCotizacion>[0]> = {}) {
  como(r);
  const g = await acc.guardarCotizacion({ ...BASE, ...x });
  if (!g.ok) throw new Error(g.error);
  return g.cotizacion;
}
const descargar = (id: string, formato: string) => GET(new Request(`http://localhost/api/cotizaciones/${id}?formato=${formato}`), { params: Promise.resolve({ id }) });

beforeEach(() => { m.filas.clear(); m.sinTabla = false; m.escrituras.length = 0; m.role = null; });

describe("la administradora nunca recibe costos ni ganancia", () => {
  it("formulario, cálculo, guardar, lista, detalle, enviar y aceptar", async () => {
    como(FONAVI);
    limpio(await acc.getFormularioCotizador());
    const calc = await acc.calcularCotizacion(BASE);
    limpio(calc);
    expect(calc).toMatchObject({ ok: true, calculo: { sugerido: 30, minimo: 26, regularMin: 33 } });
    const c = await crear(FONAVI);
    limpio(c);
    limpio(await acc.listarCotizador(null));
    limpio(await acc.getCotizacion(c.id));
    limpio(await acc.cambiarEstadoCotizacion(c.id, 1, "enviar"));
    const ac = await acc.aceptarCotizacion(c.id, 2, [{ P1: 15 }, { B1: 15 }, { D1: 15 }]);
    limpio(ac);
    expect(ac).toMatchObject({ ok: true, cotizacion: { estado: "aceptada", cocina: [{ cantidad: 15 }, { cantidad: 15 }, { cantidad: 15 }] } });
    // La misma cotización, vista por Jahnn, sí trae lo que queda de verdad: 450 ÷ 1.105 − 13.3209 × 15.
    como(JAHNN);
    expect(await acc.getCotizacion(c.id)).toMatchObject({ cotizacion: { interno: { resultado: { costoReal: 199.81, quedaReal: 207.43 } } } });
  });
  it("Jahnn sí los ve; el aviso de insumo viejo llega a la administradora sin nombre", async () => {
    como(JAHNN);
    const j = await acc.calcularCotizacion(BASE);
    expect(JSON.stringify(j)).toContain("INSUMO-SECRETO");
    expect(j).toMatchObject({ calculo: { interno: { resultado: { costoMin: 13.3209 } } } });
    como(FONAVI);
    const f = await acc.calcularCotizacion(BASE);
    expect(f.ok && f.calculo.avisos.join(" ")).toContain("más de 30 días");
  });
  it("mensaje, Word y PDF: sin costos, mínimo ni notas internas", async () => {
    const c = await crear(FONAVI);
    limpio(c.mensaje);
    const w = await descargar(c.id, "word");
    expect(w.status).toBe(200);
    expect(decodeURIComponent(w.headers.get("Content-Disposition")!)).toContain(`${c.numero} Cliente Uno.docx`);
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(await w.arrayBuffer());
    let texto = "";
    for (const [n, a] of Object.entries(zip.files)) if (/\.(xml|rels)$/.test(n)) texto += await a.async("string");
    const visible = texto.replace(/<[^>]+>/g, " ");
    limpio(visible);
    expect(visible).not.toMatch(/m[ií]nimo|descuento|costo|ganancia/i);
    expect(visible).toContain("S/ 450.00");
    const pdf = await descargar(c.id, "pdf");
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  }, 20000);
});

describe("precio por debajo del sugerido", () => {
  it("la administradora no puede guardarlo, pero sí pedir aprobación; mientras tanto no se exporta", async () => {
    como(FONAVI);
    expect(await acc.guardarCotizacion({ ...BASE, precio: 25 })).toMatchObject({ ok: false, error: expect.stringContaining("30.00") });
    // Entre el mínimo (26) y el sugerido (30) también: toda rebaja la aprueba Jahnn.
    expect(await acc.guardarCotizacion({ ...BASE, precio: 27 })).toMatchObject({ ok: false });
    expect(await crear(FONAVI, { precio: 27, pedirAprobacion: true })).toMatchObject({ estado: "por_aprobar", noExportable: expect.stringContaining("por aprobar") });
    expect((await crear(FONAVI, { precio: 30 })).estado).toBe("borrador");
    expect((await crear(FONAVI, { precio: 32 })).estado).toBe("borrador");
    const c = await crear(FONAVI, { precio: 25, pedirAprobacion: true, nota: "cliente grande" });
    expect(c).toMatchObject({ estado: "por_aprobar", mensaje: null, solicitudNota: "cliente grande" });
    expect((await descargar(c.id, "word")).status).toBe(409);
    expect(await acc.cambiarEstadoCotizacion(c.id, 1, "enviar")).toMatchObject({ ok: false });
    expect(await acc.resolverAprobacion(c.id, 1, true, null)).toMatchObject({ ok: false });
    como(KELLY);
    expect(await acc.resolverAprobacion(c.id, 1, true, null)).toMatchObject({ ok: false });
    como(JAHNN);
    expect(await acc.resolverAprobacion(c.id, 99, true, null)).toMatchObject({ ok: false }); // cambió después de que la vio
    expect(await acc.resolverAprobacion(c.id, 1, true, null)).toMatchObject({ ok: true, cotizacion: { estado: "borrador", aprobacion: "aprobada" } });
    como(FONAVI);
    expect((await descargar(c.id, "word")).status).toBe(200);
  });
  it("si no la aprueba, sigue sin poder exportarse; y volver a guardar borra una aprobación anterior", async () => {
    const c = await crear(FONAVI, { precio: 25, pedirAprobacion: true });
    como(JAHNN);
    await acc.resolverAprobacion(c.id, 1, false, "muy bajo");
    expect((await descargar(c.id, "word")).status).toBe(409);
    const d = await crear(FONAVI, { precio: 25, pedirAprobacion: true });
    como(JAHNN); await acc.resolverAprobacion(d.id, 1, true, null);
    expect(await crear(FONAVI, { id: d.id, version: 2, precio: 20, pedirAprobacion: true })).toMatchObject({ estado: "por_aprobar", aprobacion: null });
  });
  it("Jahnn lo guarda directo; la gerencia de finanzas, no", async () => {
    expect(await crear(JAHNN, { precio: 20 })).toMatchObject({ estado: "borrador", aprobacion: "aprobada", noExportable: null });
    como(KELLY);
    expect(await acc.guardarCotizacion({ ...BASE, precio: 20 })).toMatchObject({ ok: false });
  });
  it("sin costo: lo dice, no hay mínimo ni margen, y la administradora pide aprobación", async () => {
    const partes = [...PARTES, { nombre: "Extra", unidades: 1, refs: ["S1"] }];
    como(FONAVI);
    const r = await acc.calcularCotizacion({ ...BASE, partes });
    expect(r).toMatchObject({ calculo: { minimo: null, necesitaAprobacion: true, avisos: expect.arrayContaining([expect.stringContaining("Producto Nuevo")]) } });
    expect(await acc.guardarCotizacion({ ...BASE, partes })).toMatchObject({ ok: false });
    como(JAHNN);
    expect(await acc.calcularCotizacion({ ...BASE, partes })).toMatchObject({ calculo: { interno: { resultado: null } } });
  });
});

describe("beneficio de colaborador", () => {
  const COL = { colaborador: " Ana Prueba " };
  it("20% exacto sobre el regular, sin sumarse al de grupo", async () => {
    como(FONAVI);
    const r = await acc.calcularCotizacion({ ...BASE, beneficio: true });
    limpio(r);
    expect(r).toMatchObject({ calculo: { precio: 26.4, total: 396, sugerido: 30, descuentoTexto: "20% por colaborador", necesitaAprobacion: true } });
  });
  it("siempre lo aprueba Jahnn, aunque respete el mínimo (26.40 contra 26)", async () => {
    como(FONAVI);
    expect(await acc.guardarCotizacion({ ...BASE, ...COL })).toMatchObject({ ok: false, error: expect.stringContaining("Pedir aprobación") });
    const c = await crear(FONAVI, { ...COL, pedirAprobacion: true, nota: "cumpleaños" });
    limpio(c);
    expect(c).toMatchObject({ estado: "por_aprobar", precio: 26.4, mensaje: null, colaborador: { nombre: "Ana Prueba", porcentaje: 20 } });
    expect((await descargar(c.id, "word")).status).toBe(409);
    como(KELLY);
    expect(await acc.resolverAprobacion(c.id, 1, true, null)).toMatchObject({ ok: false });
    expect(await crear(KELLY, { ...COL, pedirAprobacion: true })).toMatchObject({ estado: "por_aprobar" });
    como(JAHNN);
    const si = await acc.resolverAprobacion(c.id, 1, true, null);
    if (!si.ok) throw new Error(si.error);
    // El cliente ve el beneficio; el nombre del colaborador es interno.
    expect(si.cotizacion.mensaje).toContain("Incluye 20% de descuento por ser colaborador de Yayi's.");
    expect(si.cotizacion.mensaje).not.toContain("Ana Prueba");
    const { documentoCotizacion } = await import("@/lib/cotizador/documento");
    const doc = JSON.stringify(documentoCotizacion(m.filas.get(c.id) as FilaCotizacion, true));
    expect(doc).toContain("20% de descuento"); expect(doc).not.toContain("Ana Prueba"); limpio(doc);
    como(FONAVI);
    expect((await descargar(c.id, "word")).status).toBe(200);
  });
  it("si Jahnn no lo aprueba no sale, aunque respete el mínimo", async () => {
    const c = await crear(FONAVI, { ...COL, pedirAprobacion: true });
    como(JAHNN);
    await acc.resolverAprobacion(c.id, 1, false, null);
    expect((await descargar(c.id, "word")).status).toBe(409);
    expect(await acc.cambiarEstadoCotizacion(c.id, 2, "enviar")).toMatchObject({ ok: false });
  });
  it("Jahnn lo guarda directo; quitarlo devuelve el precio de grupo; sin nombre no se guarda", async () => {
    const c = await crear(JAHNN, COL);
    expect(c).toMatchObject({ estado: "borrador", aprobacion: "aprobada", precio: 26.4 });
    expect(await crear(JAHNN, { id: c.id, version: 1 })).toMatchObject({ precio: 30, colaborador: null, aprobacion: null });
    expect(await acc.guardarCotizacion({ ...BASE, colaborador: "  " })).toMatchObject({ ok: false, error: expect.stringContaining("nombre") });
  });
  it("se puede poner otro precio a mano: el cliente lee «precio especial», sin un % que no es", async () => {
    const c = await crear(JAHNN, { ...COL, precio: 24 });
    expect(c).toMatchObject({ precio: 24, total: 360, aprobacion: "aprobada", colaborador: { nombre: "Ana Prueba", porcentaje: null }, descuentoTexto: "27.3% por colaborador" });
    expect(c.mensaje).toContain("Precio especial por ser colaborador de Yayi's.");
    expect(c.mensaje).not.toContain("%");
    expect(await crear(JAHNN, { ...COL, precio: 26.4 })).toMatchObject({ colaborador: { porcentaje: 20 } });
    como(JAHNN);
    expect(await acc.guardarCotizacion({ ...BASE, ...COL, precio: 30 })).toMatchObject({ ok: false });
    expect(await crear(FONAVI, { ...COL, precio: 24, pedirAprobacion: true })).toMatchObject({ estado: "por_aprobar" });
  });
  it("si el precio de grupo ya es igual o mejor, lo dice", async () => {
    const { precioColaborador } = await import("@/lib/cotizador/calculo");
    expect(precioColaborador({ regularMin: 41, sugerido: 37 }, 20)).toBe(32.8);
    expect(precioColaborador({ regularMin: 30, sugerido: 24 }, 20)).toBeNull();
    expect(precioColaborador({ regularMin: 30, sugerido: 27 }, 0)).toBeNull();
  });
});

describe("packaging, delivery y servicio", () => {
  const cargos = [{ tipo: "delivery", monto: 50, porPersona: false }, { tipo: "packaging", monto: 1, porPersona: true }];
  it("suman al total sin tocar el precio, el mínimo ni la aprobación; el cliente los ve aparte", async () => {
    como(FONAVI);
    expect(await acc.calcularCotizacion({ ...BASE, cargos })).toMatchObject({ calculo: { precio: 30, sugerido: 30, minimo: 26, totalCombo: 450, total: 515, necesitaAprobacion: false } });
    const c = await crear(FONAVI, { cargos });
    limpio(c);
    expect(c).toMatchObject({ estado: "borrador", total: 515, totalCombo: 450, cargos: [{ tipo: "packaging" }, { tipo: "delivery" }] });
    expect(c.mensaje).toContain("Total: S/ 515.00");
    for (const x of [c.mensaje, c.mensajeDetallado]) expect(x).toContain("El total también incluye:\n• Packaging: 15 × S/ 1.00 = S/ 15.00\n• Delivery: S/ 50.00");
    const { documentoCotizacion } = await import("@/lib/cotizador/documento");
    const f = m.filas.get(c.id) as FilaCotizacion;
    expect(documentoCotizacion(f).tabla?.filas).toEqual([["Combo por persona", "15", "S/ 30.00", "S/ 450.00"], ["Packaging", "15", "S/ 1.00", "S/ 15.00"], ["Delivery", "", "", "S/ 50.00"]]);
    expect(documentoCotizacion(f, true).tabla?.filas).toHaveLength(5);
    for (const formato of ["word", "pdf"]) expect((await descargar(c.id, formato)).status).toBe(200);
    // Lo que queda de verdad se mide solo con la comida: igual que sin cargos.
    await acc.cambiarEstadoCotizacion(c.id, 1, "enviar");
    await acc.aceptarCotizacion(c.id, 2, [{ P1: 15 }, { B1: 15 }, { D1: 15 }]);
    como(JAHNN);
    expect(await acc.getCotizacion(c.id)).toMatchObject({ cotizacion: { interno: { resultado: { quedaReal: 207.43 } } } });
  }, 20000);
  it("se quitan al volver a guardar, y un monto inválido no pasa", async () => {
    const c = await crear(FONAVI, { cargos });
    expect(await crear(FONAVI, { id: c.id, version: 1 })).toMatchObject({ total: 450, cargos: [] });
    expect(await acc.guardarCotizacion({ ...BASE, cargos: [{ tipo: "delivery", monto: -400, porPersona: false }] })).toMatchObject({ ok: false, error: expect.stringContaining("delivery") });
  });
});

describe("cada una en su sede", () => {
  it("Centro no ve, descarga ni toca lo de Fonavi, ni crea en su nombre", async () => {
    const c = await crear(FONAVI);
    como(CENTRO);
    expect(await acc.listarCotizador(null)).toMatchObject({ filas: [] });
    expect(await acc.listarCotizador("fonavi")).toMatchObject({ ok: false });
    expect(await acc.getCotizacion(c.id)).toMatchObject({ ok: false });
    expect(await acc.cambiarEstadoCotizacion(c.id, 1, "enviar")).toMatchObject({ ok: false });
    expect((await descargar(c.id, "word")).status).toBe(404);
    expect(await acc.guardarCotizacion(BASE)).toMatchObject({ ok: false });
    expect(await acc.guardarCotizacion({ ...BASE, sede: "centro", id: c.id, version: 1 })).toMatchObject({ ok: false });
    como(JAHNN);
    expect(await acc.listarCotizador(null)).toMatchObject({ filas: [{ id: c.id }] });
  });
  it("sin sesión, Atelier, verificador y bots: nada", async () => {
    for (const r of [null, { kind: "admin", sede: 1 }, { kind: "verif", sede: 2 }, { kind: "lector", userId: 1, nombre: "b" }] as SessionRole[]) {
      como(r);
      for (const x of [await acc.listarCotizador(null), await acc.getFormularioCotizador(), await acc.calcularCotizacion(BASE), await acc.guardarCotizacion(BASE), await acc.getCotizacion("id-1"), await acc.guardarPlantilla("x", PARTES)]) expect(x.ok).toBe(false);
      expect((await descargar("id-1", "word")).status).toBe(403);
    }
  });
  it("la configuración y la tasa son solo de Jahnn", async () => {
    const { CONFIG_INICIAL } = await import("@/lib/cotizador/config");
    for (const r of [FONAVI, KELLY]) {
      como(r);
      for (const x of [await acc.getConfigCotizador(), await acc.guardarConfigCotizador(CONFIG_INICIAL), await acc.guardarTasaImpuesto({ desde: "2028-01-01", tasa: 0.18 })]) expect(x.ok).toBe(false);
    }
    expect(m.escrituras).toHaveLength(0);
    como(JAHNN);
    expect(await acc.guardarConfigCotizador(CONFIG_INICIAL)).toMatchObject({ ok: true });
  });
});

it("eliminar: Jahnn, cualquiera; los demás, solo sus borradores", async () => {
  const mio = await crear(FONAVI), deJahnn = await crear(JAHNN), pendiente = await crear(FONAVI, { precio: 20, pedirAprobacion: true });
  for (const r of [null, CENTRO] as SessionRole[]) { como(r); expect(await acc.eliminarCotizacion(mio.id, mio.version)).toMatchObject({ ok: false }); }
  como(KELLY);
  expect(await acc.eliminarCotizacion(mio.id, mio.version)).toMatchObject({ ok: false });
  como(FONAVI);
  for (const c of [deJahnn, pendiente]) expect(await acc.eliminarCotizacion(c.id, c.version)).toMatchObject({ ok: false, error: expect.stringContaining("borradores") });
  expect(await acc.eliminarCotizacion(mio.id, mio.version + 1)).toMatchObject({ ok: false });
  expect(await acc.eliminarCotizacion(mio.id, mio.version)).toEqual({ ok: true });
  expect(await acc.getCotizacion(mio.id)).toMatchObject({ ok: false });
  const enviada = await crear(FONAVI, { personas: 16 });
  const e = await acc.cambiarEstadoCotizacion(enviada.id, enviada.version, "enviar");
  if (!e.ok) throw new Error(e.error);
  expect(await acc.eliminarCotizacion(enviada.id, e.cotizacion.version)).toMatchObject({ ok: false });
  como(JAHNN);
  expect(await acc.eliminarCotizacion(enviada.id, e.cotizacion.version)).toEqual({ ok: true });
});

it("el aviso de «por aprobar» solo le llega a Jahnn", async () => {
  const { getCotizacionesPorAprobar } = await import("./cotizador-aprobaciones");
  for (const r of [null, KELLY, FONAVI, { kind: "admin", sede: 1 }] as SessionRole[]) { como(r); expect(await getCotizacionesPorAprobar()).toBeNull(); }
  como(JAHNN);
  expect(await getCotizacionesPorAprobar()).toEqual([]);
});

it("una enviada no cambia: hay que duplicarla", async () => {
  const c = await crear(FONAVI);
  await acc.cambiarEstadoCotizacion(c.id, 1, "enviar");
  expect(await acc.guardarCotizacion({ ...BASE, id: c.id, version: 2, precio: 33 })).toMatchObject({ ok: false, error: expect.stringContaining("Duplícala") });
});

it("sin el SQL pegado avisa con calma", async () => {
  m.sinTabla = true;
  como(FONAVI);
  expect(await acc.getFormularioCotizador()).toMatchObject({ ok: false, falta: true });
});
