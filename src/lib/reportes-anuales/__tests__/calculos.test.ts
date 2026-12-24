import { describe, expect, it } from "vitest";
import { cifrasDelMes } from "@/lib/seis-cifras-mes";
import { cambiosDePrecio, type Compra } from "../compras";
import { controlDias, controlDuplicados, controlPresupuesto, controlProductos, controlVentaMensual } from "../control";
import { filasCostos, productosPorRevisar } from "../costos";
import { fechaLima, leerFiltro, mesesConDatos, mesesEntre, permisosDe, sedesDe } from "../filtro";
import { calcularEbitda, categoriaEnReporte, descripcionSegura, filasGastos, proveedorDe, resultadoDeSede, SIN_CLASIFICAR } from "../gastos";
import { compararConEbitda, filasPresupuesto, proximaCuota } from "../plan";
import { codigosDe } from "../planilla";
import { rangos } from "../estados";
import { filasVentas } from "../ventas";
import { datos, gasto } from "./fixture";

describe("EBITDA y margen", () => {
  it("EBITDA = ventas − variables − fijos", () => expect(calcularEbitda(1000, 400, 350)).toEqual({ monto: 250, pct: 0.25 }));
  it("con ventas en cero hay monto, pero no porcentaje", () => expect(calcularEbitda(0, 100, 50)).toEqual({ monto: -150, pct: null }));
  it("sin ventas registradas no hay EBITDA", () => expect(calcularEbitda(null, 100, 50)).toEqual({ monto: null, pct: null }));

  it("margen = (precio − costo) / precio; sin precio queda vacío, no infinito", () => {
    const [a, b] = filasCostos([], [
      { ref: "AT-1", cartaRef: null, nombre: "A", categoria: null, costo: 2, interno: 5, b2b: null, publico: 10, actualizado: null },
      { ref: "AT-2", cartaRef: null, nombre: "B", categoria: null, costo: 2, interno: 0, b2b: null, publico: null, actualizado: null },
    ]);
    expect([a.margenAtelier, a.margenCafeteria]).toEqual([0.6, 0.5]);
    expect([b.interno, b.margenAtelier, b.margenCafeteria]).toEqual([null, null, null]);
  });

  it("lo que hace Atelier y está en la carta sale una sola vez", () => {
    const carta = [{ ref: "AT-1", nombre: "A", seccion: "Postres", origen: "Atelier", precio: 10, costo: 5, costoInsumos: 2, estado: "En carta", actualizado: null }];
    const filas = filasCostos(carta, [{ ref: "REC:1", cartaRef: "AT-1", nombre: "A", categoria: null, costo: 2, interno: 5, b2b: null, publico: 10, actualizado: null }]);
    expect(filas).toHaveLength(1);
    expect(filas[0].activo).toBe(true);
  });

  it("marca los activos sin costo o con costo ≥ precio, y deja en paz a los retirados", () => {
    const c = (ref: string, costo: number, estado = "En carta") => ({ ref, nombre: ref, seccion: "S", origen: "Cafetería", precio: 10, costo, costoInsumos: costo, estado, actualizado: null });
    expect(productosPorRevisar(filasCostos([c("sin", 0), c("igual", 10), c("bien", 3), c("retirado", 0, "Retirado")], [])).map((x) => x.producto)).toEqual(["sin", "igual"]);
  });
});

describe("gastos", () => {
  const mes = "2026-06";
  const conVentas = [{ date: `${mes}-01`, total: 500 }, { date: `${mes}-30`, total: 500 }];

  it("un compartido suma solo la parte de la sede y muestra las tres partes", () => {
    const d = datos(1, "Atelier", mes, [gasto("x", `${mes}-30`, "LIMPIEZA", 90, { propio: 30 })], conVentas);
    const [f] = filasGastos(d, new Map([["x", { atelier: 30, fonavi: 30, centro: 30 }]]));
    expect([f.monto, f.pagado, f.compartido, f.partes?.fonavi]).toEqual([30, 90, true, 30]);
  });

  it("deudas, impuestos, transferencias, préstamos y copias de Atelier no entran en el EBITDA", () => {
    const d = datos(2, "Fonavi", mes, [
      gasto("a", `${mes}-01`, "PRÉSTAMOS Y TARJETAS", 1), gasto("b", `${mes}-01`, "IMPUESTOS", 1), gasto("c", `${mes}-01`, "INSUMOS", 1, { transferenciaInterna: true }),
      gasto("d", `${mes}-01`, "INSUMOS", 1, { prestamoSocio: true }), gasto("e", `${mes}-01`, "INSUMOS", 1, { metodo: "pendiente_atelier" }), gasto("f", `${mes}-30`, "INSUMOS", 1),
    ], conVentas);
    expect(filasGastos(d, new Map()).map((f) => f.entra)).toEqual([false, false, false, false, false, true]);
  });

  it("lo sin clasificar no se decide: va aparte y explica la diferencia con el sistema", () => {
    const d = datos(2, "Fonavi", mes, [gasto("a", `${mes}-02`, "INSUMOS", 200), gasto("b", `${mes}-30`, "POR ACLARAR", 50)], conVentas);
    const filas = filasGastos(d, new Map()), cifras = cifrasDelMes(d);
    expect(filas[1].tipo).toBe(SIN_CLASIFICAR);
    const r = resultadoDeSede({ mes, nombre: "Fonavi", ventas: 1000, filas, cifras, sistema: 750, terminado: true });
    expect([r.ebitda, r.sinClasificar, r.sistema, r.diferencia, r.utilidad]).toEqual([800, 50, 750, 50, 750]);
    expect(r.detalle).not.toContain("Sin explicar");
  });

  it("la utilidad neta es la misma «ganancia» de las seis cifras", () => {
    const d = datos(2, "Fonavi", mes, [gasto("a", `${mes}-02`, "INSUMOS", 200), gasto("b", `${mes}-03`, "IMPUESTOS", 30), gasto("c", `${mes}-30`, "POR ACLARAR", 50)], conVentas);
    const cifras = cifrasDelMes(d);
    expect(resultadoDeSede({ mes, nombre: "Fonavi", ventas: 1000, filas: filasGastos(d, new Map()), cifras, sistema: null, terminado: true }).utilidad).toBe(cifras.ganancia);
  });

  it("el «préstamo vehicular» de Atelier es planilla; en otra sede no se toca", () => {
    expect(categoriaEnReporte(1, "PRÉSTAMOS Y TARJETAS", "PRÉSTAMO VEHICULAR")).toBe("PLANILLA");
    expect(categoriaEnReporte(1, "OTRA", "SUELDO JUANI & JAHNN")).toBe("PLANILLA");
    expect(categoriaEnReporte(2, "PRÉSTAMOS Y TARJETAS", "PRÉSTAMO VEHICULAR")).toBe("PRÉSTAMOS Y TARJETAS");
  });

  it("la planilla sale sin nombres; el proveedor sale del último paréntesis", () => {
    expect(descripcionSegura("PLANILLA", "SUELDO JUNIO (PERSONA INVENTADA)")).not.toContain("PERSONA");
    expect(proveedorDe("HARINA (2 sacos) (MOLINO X) [FA 001-1]", true)).toBe("MOLINO X");
    expect(proveedorDe("HARINA", true)).toBeNull();
    expect(proveedorDe("Compra (2 kg)", false)).toBeNull();
  });
});

describe("presupuesto contra EBITDA objetivo", () => {
  const filas = filasPresupuesto([{ categoria: "ALQUILER", modo: "soles", valor: 300 }, { categoria: "INSUMOS", modo: "pct", valor: 50 }, { categoria: "PRÉSTAMOS Y TARJETAS", modo: "soles", valor: 999 }], 1000, null);
  it("gasto máximo = meta × (1 − EBITDA); las deudas no cuentan", () => expect(compararConEbitda(1000, 10, filas)).toEqual({ maximo: 900, presupuesto: 800, diferencia: 100 }));
  it("con meta en cero el máximo es cero, no vacío", () => expect(compararConEbitda(0, 10, filas)).toMatchObject({ maximo: 0, diferencia: -800 }));
  it("sin meta u objetivo no se compara", () => expect(compararConEbitda(null, 10, filas).diferencia).toBeNull());
  it("Control marca el presupuesto que se pasa", () => {
    expect(controlPresupuesto("Fonavi", "2027-01", compararConEbitda(1000, 30, filas)).resultado).toBe("Revisar");
    expect(controlPresupuesto("Fonavi", "2027-01", compararConEbitda(1000, 10, filas)).resultado).toBe("OK");
  });
  it("antes de que empiece el mes, gastado va vacío; después, cero es cero", () => {
    expect(filas[0].gastado).toBeNull();
    expect(filasPresupuesto([{ categoria: "ALQUILER", modo: "soles", valor: 300 }], 1000, {})[0]).toMatchObject({ gastado: 0, saldo: 300 });
  });
});

describe("filtros en hora de Lima", () => {
  it("a las 11 p. m. de Lima todavía es el mismo día (en UTC ya es el siguiente)", () => {
    expect(fechaLima(new Date("2026-07-01T04:00:00Z"))).toBe("2026-06-30");
    expect(fechaLima(new Date("2026-07-01T05:00:00Z"))).toBe("2026-07-01");
  });
  it("los meses que no empiezan en Lima no se leen", () => {
    const r = leerFiltro({ desde: "2026-05", hasta: "2026-08" });
    expect(r.ok && mesesConDatos(r.filtro, "2026-06-30")).toEqual(["2026-05", "2026-06"]);
  });
  it("sede y meses", () => {
    const r = leerFiltro({ sede: "2", desde: "2026-11", hasta: "2027-02" });
    expect(r.ok && sedesDe(r.filtro).map((s) => s.nombre)).toEqual(["Fonavi"]);
    expect(mesesEntre("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
  it("sin filtros: todas las sedes, enero a diciembre de 2026", () => expect(leerFiltro({})).toEqual({ ok: true, filtro: { sede: null, desde: "2026-01", hasta: "2026-12" } }));
  it("rechaza lo inválido", () => {
    for (const p of [{ sede: "9" }, { desde: "2026-13" }, { desde: "2026-05", hasta: "2026-04" }, { desde: "2020-01" }, { desde: "2026-01'--" }]) expect(leerFiltro(p).ok).toBe(false);
  });
});

describe("permisos", () => {
  it("solo dirección descarga; la gerencia de finanzas, sin metas", () => {
    expect(permisosDe({ kind: "full", quien: "jahnn" })).toEqual({ planilla: true, cajaDeudas: true, metas: true });
    expect(permisosDe({ kind: "full", quien: "kelly", finanzas: true })?.metas).toBe(false);
    for (const r of [null, { kind: "admin", sede: 2 }, { kind: "verif", sede: 3 }, { kind: "lector", userId: 1, nombre: "X" }, { kind: "equipo", userId: 1, nombre: "X" }, { kind: "highlight", userId: 1, nombre: "X" }] as const) expect(permisosDe(r)).toBeNull();
  });
});

describe("ventas, precios y revisiones", () => {
  it("corregido a mano: solo cuando el registro corregido es la cifra que manda", () => {
    const dia = (fuente: "admin" | "byte") => filasVentas({ businessId: 2, dias: new Map([["2026-11-05", { total: 120, fuente, motivo: "x" } as never]]), reporte: new Map(), byte: new Map(), cambios: [{ date: "2026-11-05", antes: 100, despues: 120, creadoEn: "2026-11-06" }] })[0];
    expect([dia("admin").corregido, dia("admin").original]).toEqual(["Sí", 100]);
    expect([dia("byte").corregido, dia("byte").original]).toEqual(["No", null]);
  });
  const c = (fecha: string, unidad: string, cantidad: number, total: number): Compra => ({ fecha, businessId: 1, insumo: "Harina", proveedor: "X", cantidad, unidad, total });
  it("no mezcla unidades y usa abril como base", () => {
    const r = cambiosDePrecio([c("2026-04-02", "kg", 10, 40), c("2026-04-20", "kg", 10, 60), c("2026-09-01", "kg", 1, 6), c("2026-09-01", "saco", 1, 200)], "2026-04");
    expect(r.map((x) => x.unidad)).toEqual(["saco", "kg"]);
    expect(r[1]).toMatchObject({ precioBase: 5, precioUltimo: 6, cambio: 0.2 });
  });
  it("sin compras en abril usa la primera con su fecha; sin cantidad no inventa precio", () => {
    expect(cambiosDePrecio([c("2026-10-05", "kg", 1, 4), c("2026-10-20", "kg", 1, 5)], "2026-04")[0]).toMatchObject({ precioBase: 4, fechaBase: "2026-10-05", cambio: 0.25 });
    expect(cambiosDePrecio([c("2026-10-05", "kg", 0, 4)], "2026-04")[0]).toMatchObject({ precioBase: null, cambio: null });
  });
  it("venta diaria, productos (5%), días y duplicados", () => {
    expect(controlVentaMensual("A", "2026-06", 100, 100, "x").resultado).toBe("OK");
    expect(controlVentaMensual("A", "2026-06", 100, 100.5, "x").resultado).toBe("Revisar");
    expect(controlProductos("A", "2026-06", 105, 100).resultado).toBe("OK");
    expect(controlProductos("A", "2026-06", 106, 100).resultado).toBe("Revisar");
    expect(controlProductos("A", "2026-06", 106, 0).resultado).toBe("Revisar");
    const dias = (cerrados: Map<string, string>) => controlDias({ sede: "A", mes: "2026-06", dias: ["2026-06-01", "2026-06-02"], conVenta: new Set(["2026-06-01"]), cerrados, esperados: [0, 1, 2, 3, 4, 5, 6] }).resultado;
    expect([dias(new Map()), dias(new Map([["2026-06-02", "Cerrado"]]))]).toEqual(["Revisar", "OK"]);
    const d = datos(2, "Fonavi", "2026-06", [gasto("a", "2026-06-02", "INSUMOS", 5), gasto("b", "2026-06-02", "INSUMOS", 5), gasto("c", "2026-06-03", "INSUMOS", 5)], []);
    expect(controlDuplicados("Fonavi", "2026-06", filasGastos(d, new Map())).map((x) => [x.resultado, x.diferencia])).toEqual([["Revisar", 5]]);
  });
  it("próxima cuota: el día 31 cae en fin de mes, y una deuda terminada no tiene", () => {
    expect(proximaCuota({ diaPago: 31, desde: null, terminaEn: null, saldado: false }, "2027-02-10")).toBe("2027-02-28");
    expect(proximaCuota({ diaPago: 5, desde: null, terminaEn: null, saldado: false }, "2026-12-10")).toBe("2027-01-05");
    expect(proximaCuota({ diaPago: 5, desde: null, terminaEn: "2026-12", saldado: false }, "2026-12-10")).toBeNull();
  });
  it("junta meses seguidos", () => expect(rangos(["2026-01", "2026-02", "2026-03", "2026-06"])).toBe("ene–mar 2026, jun 2026"));
  it("la misma persona en dos sedes lleva un solo código, sin importar el orden", () => {
    const t = (id: string, dni: string, businessId: number, creado: string) => ({ id, dni, businessId, cargo: null, jornada: null, horasSemanales: null, creado });
    const xs = [t("1", "A", 2, "2026-01"), t("2", "B", 2, "2026-02"), t("3", "A", 3, "2026-03")];
    expect([...codigosDe(xs)]).toEqual([["A", "T01"], ["B", "T02"]]);
    expect(codigosDe([...xs].reverse())).toEqual(codigosDe(xs));
  });
});
