/** Cotizador de grupos: mensaje, nombres, vigencia y reglas de estado. */
import { describe, expect, it } from "vitest";
import { mensajeCotizacion, nombreCliente, soles, textoParte } from "../mensaje";
import { accesoCotizador, estadoEfectivo, motivoNoExportable, nombreArchivo, numeroCotizacion, validaHasta, validarEntrada } from "../reglas";

const o = (ref: string, nombre: string) => ({ ref, nombre });
const ATAJOS = [
  { nombre: "Jugos", texto: "jugo", refs: ["J1", "J2"] },
  { nombre: "Cafés simples", texto: "café (pasado o americano)", refs: ["C1", "C2"] },
  { nombre: "Infusiones", texto: "infusión", refs: ["I1", "I2"] },
];
const bebidas = [o("J1", "Jugo de Fresa"), o("J2", "Jugo de Piña"), o("C1", "Café Pasado"), o("C2", "Café Americano"), o("I1", "Valentina"), o("I2", "Masala Chai")];

describe("mensaje para copiar", () => {
  it("sale igual al ejemplo de Jahnn", () => {
    const lineas = [
      textoParte({ nombre: "Principal", unidades: 1, opciones: [o("P", "Sánguche de Pollo con Piña")] }, ATAJOS),
      textoParte({ nombre: "Bebida", unidades: 1, opciones: bebidas }, ATAJOS),
      textoParte({ nombre: "Postre", unidades: 1, opciones: [o("A", "Pie de Manzana"), o("B", "Rollo de Canela")] }, ATAJOS),
    ];
    expect(mensajeCotizacion({ precio: 28, total: 420, lineas, eligen: true, hora: null })).toBe([
      "*Precio: S/ 28.00 por persona. Total: S/ 420.00*, con IGV incluido.", "", "Cada persona recibe:",
      "• Sánguche de pollo con piña",
      "• Una bebida: jugo, café (pasado o americano) o infusión",
      "• Un postre: pie de manzana o rollo de canela", "",
      "Por favor, confirmar la hora y cuántas personas eligen cada opción.",
    ].join("\n"));
  });
  it("un atajo incompleto se nombra producto por producto; varias unidades se dicen", () => {
    expect(textoParte({ nombre: "Bebida", unidades: 1, opciones: bebidas.slice(0, 3) }, ATAJOS)).toBe("Una bebida: jugo o café pasado");
    expect(textoParte({ nombre: "Bebida", unidades: 2, opciones: bebidas.slice(1, 3) }, ATAJOS)).toBe("Bebida (2 por persona): jugo de piña o café pasado");
    expect(textoParte({ nombre: "X", unidades: 2, opciones: [o("T", "Triple Yayi’s")] }, [])).toBe("2 × Triple Yayi's");
  });
  it("no vuelve a pedir la hora si ya está", () => {
    expect(mensajeCotizacion({ precio: 1, total: 1, lineas: ["a"], eligen: true, hora: "10:00" })).toContain("confirmar cuántas personas eligen");
  });
  it("nombres y montos", () => {
    expect(nombreCliente("Jugo de Fresa", "Fresa")).toBe("Jugo de Fresa");
    expect(nombreCliente("Roll de Canela", "Rollo de Canela")).toBe("Rollo de Canela");
    expect(nombreCliente("Triple de pollo - mostrador", "Triple de pollo (mostrador)")).toBe("Triple de pollo");
    expect(nombreCliente("Agua Andea ⭐", null)).toBe("Agua Andea");
    expect(soles(1280)).toBe("S/ 1,280.00");
  });
});

describe("reglas", () => {
  it("vigencia: los días configurados, sin pasar del evento", () => {
    expect(validaHasta("2026-12-27", 7, "2027-01-30")).toBe("2027-01-03");
    expect(validaHasta("2026-12-27", 7, "2026-12-28")).toBe("2026-12-28");
  });
  it("vencida se deduce del día", () => {
    expect(estadoEfectivo({ estado: "enviada", validaHasta: "2026-12-28" }, "2026-12-28")).toBe("enviada");
    expect(estadoEfectivo({ estado: "enviada", validaHasta: "2026-12-28" }, "2026-12-29")).toBe("vencida");
    expect(estadoEfectivo({ estado: "aceptada", validaHasta: "2026-12-28" }, "2026-12-29")).toBe("aceptada");
  });
  it("no se exporta por aprobar ni bajo el sugerido sin aprobar", () => {
    const c = { estado: "borrador" as const, precio: 27, sugerido: 30, minimo: 27, aprobada: false, colaborador: false, validaHasta: "2027-01-01" };
    expect(motivoNoExportable(c, "2026-12-27")).toMatch(/debajo del sugerido/);
    expect(motivoNoExportable({ ...c, estado: "por_aprobar" }, "2026-12-27")).toMatch(/por aprobar/);
    expect(motivoNoExportable({ ...c, minimo: null }, "2026-12-27")).toBeTruthy();
    expect(motivoNoExportable({ ...c, aprobada: true }, "2026-12-27")).toBeNull();
    expect(motivoNoExportable({ ...c, precio: 30 }, "2026-12-27")).toBeNull();
    expect(motivoNoExportable({ ...c, precio: 30 }, "2027-01-02")).toMatch(/vencieron/);
  });
  it("número y nombre de archivo", () => {
    expect(numeroCotizacion(2, 2027, 1)).toBe("COT-FON-2027-001");
    expect(numeroCotizacion(3, 2027, 1234)).toBe("COT-CEN-2027-1234");
    expect(nombreArchivo("COT-FON-2027-001", "Ana / Cía: \"X\"", "docx")).toBe("COT-FON-2027-001 Ana Cía X.docx");
  });
  it("quién entra: dirección y las administradoras de cafetería; decide solo Jahnn", () => {
    expect(accesoCotizador({ kind: "full", quien: "jahnn" })).toMatchObject({ sedes: [2, 3], verCostos: true, decide: true });
    expect(accesoCotizador({ kind: "full", quien: "kelly", finanzas: true, nombre: "K" })).toMatchObject({ verCostos: true, decide: false });
    expect(accesoCotizador({ kind: "admin", sede: 2 })).toMatchObject({ sedes: [2], verCostos: false, decide: false });
    for (const r of [null, { kind: "admin", sede: 1 }, { kind: "verif", sede: 2 }, { kind: "lector", userId: 1, nombre: "b" }, { kind: "equipo", userId: 1, nombre: "e" }, { kind: "highlight", userId: 1, nombre: "h" }] as const) expect(accesoCotizador(r)).toBeNull();
  });
  it("revisa lo que se ingresa", () => {
    const e = { sede: "fonavi", cliente: "Ana", contacto: null, fechaEvento: "2026-12-28", hora: "10:30", personas: 15, partes: [{ nombre: "Bebida", unidades: 1, refs: ["A"] }] };
    expect(validarEntrada(e, "2026-12-27")).toBeNull();
    expect(validarEntrada({ ...e, fechaEvento: "2026-12-26" }, "2026-12-27")).toMatch(/ya pasó/);
    expect(validarEntrada({ ...e, fechaEvento: "2026-02-31" }, "2026-01-01")).toMatch(/fecha/);
    expect(validarEntrada({ ...e, personas: 1.5 }, "2026-12-27")).toBeTruthy();
    expect(validarEntrada({ ...e, cliente: " " }, "2026-12-27")).toMatch(/cliente/);
    expect(validarEntrada({ ...e, partes: [{ nombre: "Bebida", unidades: 1, refs: ["A", "A"] }] }, "2026-12-27")).toBeTruthy();
  });
});
