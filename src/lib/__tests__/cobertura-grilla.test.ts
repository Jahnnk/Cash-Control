import { describe, it, expect } from "vitest";
import { celdaCobertura, marcarSospechosas, type PeriodoCargado } from "../productos/cobertura-rotacion";
import { mesesDesdeAbril } from "../productos/cobertura-datos";
import { mesesEnPalabras, casilla, FaltaSubir, type DatosCobertura } from "../../app/grupo/productos/grilla-cobertura";
import { reportesQueFaltan, reportesPorRevisar, todoCompleto, REPORTES_DEL_DASHBOARD, REPORTES_DE_PRODUCTOS } from "../productos/estado-reportes";
import { otraPuerta, tituloVentana } from "../productos/puerta-reportes";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { GrillaCobertura } from "../../app/grupo/productos/grilla-cobertura";

const p = (businessId: number, month: string, desde: string, hasta: string, origen: "sede" | "direccion" = "sede"): PeriodoCargado => ({ businessId, month, origen, desde, hasta, ventas: 1000, cargadoEl: null });
const HOY = "2026-10-04";

describe("la grilla de reportes de Byte", () => {
  it("los meses van de abril al mes en curso", () => {
    expect(mesesDesdeAbril(HOY)).toEqual(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]);
  });

  it("junta meses seguidos para decirlo corto", () => {
    expect(mesesEnPalabras(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08"])).toBe("abril a agosto");
    expect(mesesEnPalabras(["2026-04", "2026-06", "2026-10"])).toBe("abril · junio · octubre");
    expect(mesesEnPalabras(["2025-12", "2026-01"])).toBe("diciembre a enero");
  });

  it("cada casilla dice cuál de los tres reportes falta (agosto de Fonavi: ventas, mayor incompleta y menor)", () => {
    const datos: DatosCobertura = {
      hoy: HOY,
      periodos: [p(2, "2026-08", "2026-08-01", "2026-08-20"), p(2, "2026-09", "2026-09-01", "2026-09-30", "direccion")],
      ventas: [{ businessId: 2, month: "2026-09", desde: "2026-09-01", hasta: "2026-09-30", dias: 30, total: 1000 }],
      menor: [{ businessId: 2, desde: "2026-09-01", hasta: "2026-09-30" }],
    };
    expect(reportesQueFaltan(casilla(datos, 2, "2026-08").tres)).toEqual(["ventas", "mayor", "menor"]);
    expect(reportesQueFaltan(casilla(datos, 2, "2026-09").tres)).toEqual([]);
    // Otra sede no hereda lo de Fonavi.
    expect(reportesQueFaltan(casilla(datos, 3, "2026-09").tres)).toEqual(["ventas", "mayor", "menor"]);
  });

  it("la mayor rotación que subió la sede cuenta como completa (desde el 10-oct-2026 la sube la sede)", () => {
    const datos: DatosCobertura = { hoy: HOY, periodos: [p(2, "2026-05", "2026-05-01", "2026-05-31")], ventas: [], menor: [] };
    expect(casilla(datos, 2, "2026-05").tres.mayor).toEqual({ estado: "completo", texto: "mes completo" });
  });

  it("la menor rotación de seis meses completa todos esos meses a la vez", () => {
    const datos: DatosCobertura = { hoy: HOY, periodos: [], ventas: [], menor: [{ businessId: 2, desde: "2026-04-01", hasta: "2026-09-30" }] };
    for (const m of ["2026-04", "2026-07", "2026-09"]) expect(casilla(datos, 2, m).tres.menor.estado).toBe("completo");
  });

  it("FaltaSubir es un componente (no se rompe al armarse)", () => {
    expect(typeof FaltaSubir).toBe("function");
  });
});

describe("la alarma de «carga parcial» no salta con un mes recién empezado", () => {
  const meses = ["2026-07", "2026-08", "2026-09", "2026-10"];
  const ps = [
    { ...p(1, "2026-07", "2026-07-01", "2026-07-31"), ventas: 40000 }, { ...p(1, "2026-08", "2026-08-01", "2026-08-31"), ventas: 40000 },
    { ...p(1, "2026-09", "2026-09-01", "2026-09-30"), ventas: 40000 }, { ...p(1, "2026-10", "2026-10-01", "2026-10-03"), ventas: 300 },
  ];
  it("4 días de octubre no se marcan sospechosos aunque vendan menos por día", () => {
    expect(marcarSospechosas(meses.map((m) => celdaCobertura(ps, m, "2026-10-05")))[3].sospechosa).toBeFalsy();
  });
  it("un mes cerrado que vende muy poco por día sigue marcándose", () => {
    const poco = [{ ...ps[0], ventas: 5000 }, ps[1], ps[2]];
    expect(marcarSospechosas(meses.slice(0, 3).map((m) => celdaCobertura(poco, m, "2026-10-05")))[0].sospechosa).toBe(true);
  });
});


describe("un reporte subido que no cuadra con ventas NO es «falta subir» (Atelier abril, 5-oct-2026)", () => {
  // Gerencia subió la mayor rotación de abril (S/54,897) y el reporte de ventas dice S/38,664: el archivo está guardado.
  const datos: DatosCobertura = {
    hoy: "2026-10-05",
    periodos: [{ businessId: 1, month: "2026-04", origen: "direccion", desde: "2026-04-01", hasta: "2026-04-30", ventas: 54897.23, cargadoEl: null }],
    ventas: [{ businessId: 1, month: "2026-04", desde: "2026-04-01", hasta: "2026-04-30", dias: 28, total: 38664.45 }],
    menor: [{ businessId: 1, desde: "2026-04-01", hasta: "2026-04-30" }],
  };
  const { tres } = casilla(datos, 1, "2026-04");

  it("no cuenta como falta: queda «por revisar»", () => {
    expect(tres.mayor.estado).toBe("revisar");
    expect(reportesQueFaltan(tres)).toEqual([]);
    expect(reportesPorRevisar(tres)).toEqual(["mayor"]);
    expect(todoCompleto(tres)).toBe(false); // tampoco es ✓
  });

  it("la tarjeta no dice «Falta»: dice «Subido · revisar», con ≠ y el motivo", () => {
    const html = renderToStaticMarkup(createElement(GrillaCobertura, { datos, onCelda: () => {} }));
    const tarjeta = html.slice(html.indexOf("Atelier"));
    expect(tarjeta).toContain("Subido · revisar");
    expect(tarjeta).toContain("subido, no cuadra con ventas (+42%)");
    expect(tarjeta).toContain("≠");
    expect(tarjeta).not.toMatch(/Falta 1 de 3/);
    expect(tarjeta).toContain("bg-orange-50");
  });

  it("un reporte que SÍ falta sigue diciendo «Falta» (mayo de Atelier: nada subido)", () => {
    const html = renderToStaticMarkup(createElement(GrillaCobertura, { datos, onCelda: () => {} }));
    expect(html).toMatch(/Faltan 3 de 3/);
  });

  it("la lista «Falta subir» no repite lo ya subido: lo manda aparte, «para revisar»", () => {
    const html = renderToStaticMarkup(createElement(FaltaSubir, { datos, soloSede: 1 }));
    expect(html).toContain("para revisar (no hay que volver a subirlo)");
    expect(html).toContain("Mayor rotación de abril: no cuadra con ventas (+42%)");
    // Y abril ya no aparece como mayor rotación pendiente.
    expect(html).not.toMatch(/Mayor rotación: abril/);
  });
});

describe("una sola puerta por reporte (24-oct-2026): cada lugar mira solo sus reportes", () => {
  // Fonavi en setiembre: ventas completas, mayor completa, menor sin subir.
  const datos: DatosCobertura = {
    hoy: HOY,
    periodos: [p(2, "2026-09", "2026-09-01", "2026-09-30")],
    ventas: [{ businessId: 2, month: "2026-09", desde: "2026-09-01", hasta: "2026-09-30", dias: 30, total: 1000 }],
    menor: [],
  };
  const { tres } = casilla(datos, 2, "2026-09");

  it("en el Dashboard (solo ventas) el mes está completo aunque falte la menor rotación", () => {
    expect(reportesQueFaltan(tres, REPORTES_DEL_DASHBOARD)).toEqual([]);
    expect(todoCompleto(tres, REPORTES_DEL_DASHBOARD)).toBe(true);
  });

  it("en Productos (mayor y menor) falta 1 de 2", () => {
    expect(reportesQueFaltan(tres, REPORTES_DE_PRODUCTOS)).toEqual(["menor"]);
    const html = renderToStaticMarkup(createElement(GrillaCobertura, { datos, tipos: REPORTES_DE_PRODUCTOS, onCelda: () => {} }));
    expect(html).toContain("Falta 1 de 2");
    expect(html).not.toContain("Ventas</span>");
  });

  it("la grilla del Dashboard no habla de productos", () => {
    const html = renderToStaticMarkup(createElement(GrillaCobertura, { datos, tipos: REPORTES_DEL_DASHBOARD, onCelda: () => {} }));
    expect(html).not.toContain("en productos");
    expect(html).not.toContain("Mayor");
    expect(html).toContain("✓ Completo");
    // Centro no tiene ventas: dice «Falta», sin «de 1».
    expect(html).toMatch(/>Falta</);
    expect(html).not.toContain("de 1");
  });

  it("la lista de lo que falta solo nombra los reportes del lugar", () => {
    const dash = renderToStaticMarkup(createElement(FaltaSubir, { datos, soloSede: 2, tipos: REPORTES_DEL_DASHBOARD }));
    expect(dash).not.toContain("Menor rotación");
    const prod = renderToStaticMarkup(createElement(FaltaSubir, { datos, soloSede: 2, tipos: REPORTES_DE_PRODUCTOS }));
    expect(prod).toContain("Menor rotación");
    expect(prod).not.toContain("Reporte de ventas");
  });
});

describe("la ventana avisa si el reporte va en otro lugar", () => {
  it("un reporte de rotación en el Dashboard se manda a Productos, y el de ventas en Productos al Dashboard", () => {
    expect(otraPuerta("mayor", REPORTES_DEL_DASHBOARD)).toMatchObject({ href: "/grupo/carta?vista=datos", lugar: "La carta → Ventas y datos" });
    expect(otraPuerta("menor", REPORTES_DEL_DASHBOARD)?.error).toContain("se sube en La carta → Ventas y datos");
    expect(otraPuerta("ventas", REPORTES_DE_PRODUCTOS)).toMatchObject({ href: "/grupo/dashboard", lugar: "el Dashboard" });
    expect(otraPuerta("ventas", REPORTES_DEL_DASHBOARD)).toBeNull();
    expect(otraPuerta("mayor", REPORTES_DE_PRODUCTOS)).toBeNull();
  });
  it("el título dice qué se sube", () => {
    expect(tituloVentana(REPORTES_DEL_DASHBOARD)).toBe("Subir el reporte de ventas de Byte");
    expect(tituloVentana(REPORTES_DE_PRODUCTOS)).toBe("Subir reportes de rotación de Byte");
  });
});
