/** El menú lateral por secciones (rediseño UX, 8-oct-2026), respetando los órdenes que pidió Jahnn. */
import { describe, it, expect, vi } from "vitest";
vi.mock("next/link", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/grupo/dashboard" }));
vi.mock("@/app/actions/role", () => ({ clearRole: vi.fn() }));
import { MENU, navPara } from "./sidebar";

const segmentos = (s: Parameters<typeof navPara>[0]) => navPara(s).map((i) => i.segment);

describe("menú lateral", () => {
  it("Grupo: Reportes justo debajo de Dashboard y La carta justo debajo de Sistema de Dirección (Productos vive en La carta, 11-dic-2026)", () => {
    const g = segmentos("grupo");
    expect(g.slice(0, 4)).toEqual(["dashboard", "reportes", "direccion", "carta"]);
  });

  it("Grupo agrupa por para qué se entra y no pierde ninguna pantalla", () => {
    expect(MENU.grupo.map((s) => s.titulo)).toEqual([null, "Dirección", "Equipo", "Datos"]);
    const g = segmentos("grupo");
    for (const s of ["dashboard", "reportes", "direccion", "carta", "presupuesto", "precios-compra", "vales", "cotizador", "acuerdos", "incentivos", "insumos", "recetas", "por-definir", "configuracion"]) {
      expect(g.filter((x) => x === s), s).toHaveLength(1);
    }
    expect(g).toHaveLength(14);
  });

  it("las sedes: lo principal arriba y Configuración al final; solo Atelier tiene Clientes y lo de antes va en Datos", () => {
    for (const sede of ["fonavi", "centro", "atelier"] as const) {
      const m = segmentos(sede);
      expect(m.slice(0, 2)).toEqual(["dashboard", "panel"]);
      expect(m[m.length - 1]).toBe("configuracion");
      for (const s of ["reportes", "productos", "presupuesto"]) expect(m.filter((x) => x === s), `${sede} ${s}`).toHaveLength(1);
    }
    expect(segmentos("atelier")).toEqual(expect.arrayContaining(["clientes", "fonavi", "prestamos-socio"]));
    expect(segmentos("fonavi")).not.toContain("clientes");
    // 8-dic-2026: Propinas y Registro manual salen del menú (la ruta /registro sigue para los atajos de Reportes).
    for (const sede of ["fonavi", "centro", "atelier"] as const) {
      expect(segmentos(sede)).not.toContain("propinas");
      expect(segmentos(sede)).not.toContain("registro");
    }
    expect(segmentos("atelier").slice(-3)).toEqual(["fonavi", "prestamos-socio", "configuracion"]);
    expect(MENU.atelier.map((s) => s.titulo)).not.toContain("Clientes");
    expect(segmentos("centro")).toHaveLength(7);
    expect(segmentos("atelier")).toHaveLength(10); // + Cotizador B2B (28-dic-2026)
    // Vales de consumo (Primer cliente): desde el 23-nov-2026 viven en Grupo (solo Jahnn los emite), no en las sedes.
    for (const sede of ["fonavi", "centro", "atelier"] as const) expect(segmentos(sede)).not.toContain("vales");
    expect(segmentos("grupo")).toContain("vales");
    // Cotizadores: grupos en las cafeterías (27-dic-2026), clientes B2B en Atelier (28-dic-2026), los dos en Grupo.
    for (const sede of ["fonavi", "centro", "atelier", "grupo"] as const) expect(segmentos(sede)).toContain("cotizador");
    // Proveedores salió de las sedes (21-nov-2026): los administradores usan Control de Caja.
    for (const sede of ["fonavi", "centro", "atelier"] as const) expect(segmentos(sede)).not.toContain("panel/proveedores");
  });
});
