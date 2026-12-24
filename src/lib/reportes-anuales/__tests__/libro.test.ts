/** El Excel ya escrito: se vuelve a abrir y se comprueba contra los datos de entrada. */
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionRole } from "@/lib/session-access";
import { armarLibro } from "../armar";
import { leerFiltro } from "../filtro";
import type { Filtro, Permisos } from "../tipos";
import { escribirLibro } from "../xlsx";
import { baseDe, DNI, mesesDe, NOMBRE, TODO } from "./fixture";

const rol = vi.hoisted(() => ({ actual: null as unknown }));
const lecturas = vi.hoisted(() => ({ leerBase: vi.fn(), leerMeses: vi.fn() }));
vi.mock("@/lib/session-access", () => ({ getSessionRole: async () => rol.actual }));
vi.mock("../leer", () => lecturas);

const filtro = (sede: string | null = null): Filtro => { const r = leerFiltro({ sede, desde: "2026-06", hasta: "2026-06" }); if (!r.ok) throw new Error(r.error); return r.filtro; };
async function abrir(permisos: Permisos = TODO, sede: string | null = null) {
  const f = filtro(sede), ids = f.sede === null ? [1, 2, 3] : [f.sede];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await escribirLibro(armarLibro(baseDe(ids), mesesDe(ids), f, permisos), "15/07/2026"));
  return wb;
}
const filas = (wb: ExcelJS.Workbook, hoja: string) => {
  const ws = wb.getWorksheet(hoja)!, titulos = (ws.getRow(1).values as string[]).slice(1);
  return Array.from({ length: ws.rowCount - 1 }, (_, i) => Object.fromEntries(titulos.map((t, j) => [t, ws.getRow(i + 2).getCell(j + 1).value])));
};
const total = (xs: Record<string, unknown>[], c: string) => Math.round(xs.reduce((t, x) => t + Number(x[c] ?? 0), 0) * 100) / 100;
const todoElTexto = (wb: ExcelJS.Workbook) => wb.worksheets.flatMap((ws) => ws.getSheetValues()).map((r) => JSON.stringify(r)).join("\n");

describe("los totales del Excel son los de la base", () => {
  it("ventas y gastos, sin contar dos veces el gasto compartido", async () => {
    const wb = await abrir();
    expect(total(filas(wb, "1 Ventas diarias"), "Venta total")).toBe(3000.3);
    expect(total(filas(wb, "3 Gastos"), "Monto")).toBe(baseDe([1, 2, 3]).gastosMes.reduce((t, g) => t + g.total, 0));
    expect(filas(wb, "11 Control").filter((c) => String(c["Revisión"]).startsWith("3.")).every((c) => c.Resultado === "OK")).toBe(true);
  });
  it("el grupo sin duplicar quita la venta interna de ventas y compras, y el EBITDA no cambia", async () => {
    const r = filas(await abrir(), "4 Resultado mensual");
    const suma = r.find((x) => x.Sede === "Suma de sedes")!, sin = r.find((x) => x.Sede === "Grupo sin duplicar")!;
    expect(sin.Ventas).toBe(2450);
    expect(Number(suma["Costo de insumos"]) - Number(sin["Costo de insumos"])).toBeCloseTo(550.3, 2);
    expect(sin["EBITDA (S/)"]).toBe(suma["EBITDA (S/)"]);
  });
  it("montos como número y fechas como fecha, el mismo día", async () => {
    const v = filas(await abrir(), "1 Ventas diarias")[0];
    expect(typeof v["Venta total"]).toBe("number");
    expect((v.Fecha as Date).toISOString().slice(0, 10)).toBe("2026-06-01");
  });
  it("cero se escribe como cero y lo que falta queda vacío", async () => {
    const wb = await abrir();
    expect(filas(wb, "10 Caja")[0].Saldo).toBe(0);
    expect(filas(wb, "1 Ventas diarias")[0].Pedidos).toBeNull();
  });
});

describe("filtro por sede", () => {
  it("con una sede solo salen sus filas, y no hay filas del grupo", async () => {
    const wb = await abrir(TODO, "2");
    for (const h of ["1 Ventas diarias", "3 Gastos", "4 Resultado mensual"]) expect(new Set(filas(wb, h).map((x) => x.Sede))).toEqual(new Set(["Fonavi"]));
  });
});

describe("planilla y permisos", () => {
  it("ningún nombre ni DNI en todo el archivo; la persona sale como T01", async () => {
    const wb = await abrir(), texto = todoElTexto(wb);
    expect(texto).not.toContain(NOMBRE);
    expect(texto).not.toContain(DNI);
    expect(filas(wb, "8 Planilla").map((x) => x["Código"])).toEqual(["T01"]);
  });
  it("sin permiso no existen las hojas de planilla, metas ni caja, y Léeme lo dice", async () => {
    const wb = await abrir({ planilla: false, cajaDeudas: false, metas: false });
    expect(wb.worksheets.map((w) => w.name).filter((n) => /^(8|9|10)/.test(n))).toEqual([]);
    expect(JSON.stringify(wb.getWorksheet("0 Léeme")!.getSheetValues()).match(/No incluida/g)).toHaveLength(3);
  });
});

describe("la descarga revisa los permisos en el servidor", () => {
  beforeEach(() => { lecturas.leerBase.mockReset().mockResolvedValue(baseDe([1, 2, 3])); lecturas.leerMeses.mockReset().mockResolvedValue(mesesDe([1, 2, 3])); });
  const pedir = async (r: SessionRole, q = "desde=2026-06&hasta=2026-06") => { rol.actual = r; return (await import("@/app/api/reportes-anuales/route")).GET(new Request(`http://x/api/reportes-anuales?${q}`)); };

  it("sin sesión, administradores y solo lectura: 403 y no se lee nada", async () => {
    for (const r of [null, { kind: "admin", sede: 2 }, { kind: "lector", userId: 1, nombre: "X" }] as SessionRole[]) expect((await pedir(r)).status).toBe(403);
    expect(lecturas.leerBase).not.toHaveBeenCalled();
  });
  it("dirección recibe el archivo, sin guardarse en caché", async () => {
    const r = await pedir({ kind: "full", quien: "jahnn" });
    expect([r.status, r.headers.get("Cache-Control")]).toEqual([200, "no-store"]);
    expect(r.headers.get("Content-Disposition")).toMatch(/CashControl_Reportes_\d{4}-\d{2}-\d{2}\.xlsx/);
  });
  it("un filtro inválido no llega a la base", async () => {
    expect((await pedir({ kind: "full", quien: "jahnn" }, "sede=9")).status).toBe(400);
    expect(lecturas.leerBase).not.toHaveBeenCalled();
  });
});
