/** Datos INVENTADOS para las pruebas de reportes anuales: ninguna cifra ni nombre es real. */
import { cifrasDelMes, type DatosMesSede, type GastoMes } from "@/lib/seis-cifras-mes";
import type { Base, Meses, MesSede } from "../leer";
import type { Permisos } from "../tipos";

export const TODO: Permisos = { planilla: true, cajaDeudas: true, metas: true };
export const NOMBRE = "PERSONA INVENTADA", DNI = "00000001";

export const gasto = (id: string, fecha: string, categoria: string, monto: number, extra: Partial<GastoMes> = {}): GastoMes => ({
  id, fecha, categoria, concepto: `${id} (TIENDA X)`, monto, propio: monto, metodo: "transferencia", prestamoSocio: false, viaBanco: false, transferenciaInterna: false, importado: true, ...extra,
});

export const datos = (businessId: number, sede: string, mes: string, gastos: GastoMes[], ventas: { date: string; total: number }[]): DatosMesSede => ({
  businessId, sede, mes, finDeMes: `${mes}-30`, hoy: "2026-07-15", hastaHoy: `${mes}-30`, corteExcel: gastos.length ? `${mes}-30` : null, fuenteExcel: gastos.length > 0, gastos, ingresos: [], ventas,
  recuperos: { [`${mes}-30`]: { recuperos: [], deGastos: [] } }, avisos: [],
});

const mesSede = (d: DatosMesSede): MesSede => {
  const cifras = cifrasDelMes(d);
  return { mes: d.mes, businessId: d.businessId, sede: d.sede, datos: d, cifras, ebitdaSistema: cifras.conResultado && cifras.ventas !== null ? Math.round((cifras.ventas - cifras.costos - cifras.gastos) * 100) / 100 : null };
};

const MES = "2026-06";
const VENTAS: Record<number, number[]> = { 1: [600, 400], 2: [900, 100.1], 3: [500, 500.2] };
const dias = (id: number) => VENTAS[id].map((total, i) => ({ date: i === 0 ? `${MES}-01` : `${MES}-30`, total }));

const GASTOS: Record<number, GastoMes[]> = {
  1: [
    gasto("a1", `${MES}-02`, "INSUMOS", 200),
    // Compartido: se pagó 90 en total y a Atelier le toca 30.
    gasto("a2", `${MES}-03`, "LIMPIEZA", 90, { propio: 30 }),
    gasto("a3", `${MES}-04`, "PLANILLA", 100, { concepto: `SUELDO JUNIO (${NOMBRE})` }),
    gasto("a4", `${MES}-30`, "IMPUESTOS", 10),
  ],
  2: [gasto("f1", `${MES}-02`, "PRODUCTOS ATELIER", 300.1), gasto("f2", `${MES}-05`, "ALQUILER", 200), gasto("f3", `${MES}-30`, "POR ACLARAR", 5)],
  3: [gasto("c1", `${MES}-02`, "PRODUCTOS ATELIER", 250.2), gasto("c2", `${MES}-30`, "PRÉSTAMOS Y TARJETAS", 40)],
};
const NOMBRES: Record<number, string> = { 1: "Atelier", 2: "Fonavi", 3: "Centro" };

export function mesesDe(ids: number[]): Meses {
  const meses = ids.map((id) => mesSede(datos(id, NOMBRES[id], MES, GASTOS[id], dias(id))));
  return {
    meses, ebitdaGrupo: new Map(), partes: new Map([["a2", { atelier: 30, fonavi: 30, centro: 30 }]]),
    ventaMetas: new Map(ids.map((id) => [`${id}|${MES}`, Math.round(VENTAS[id].reduce((t, x) => t + x, 0) * 100) / 100])), ventaManual: new Map(), objetivos: null, realPlan: new Map(),
  };
}

export function baseDe(ids: number[]): Base {
  return {
    hoy: "2026-07-15", fuentes: new Map(ids.map((id) => [id, { byte: dias(id), kelly: [], registro: [] }])), reporteDia: [], cambios: [],
    productos: ids.map((businessId) => ({ mes: MES, businessId, nombreByte: "Y-PAN X", producto: null, categoria: null, canal: null, unidades: 3, venta: 1000 })),
    // Lo que sumaría la base: la parte propia de cada gasto.
    gastosMes: ids.map((businessId) => ({ businessId, mes: MES, n: GASTOS[businessId].length, ultimo: `${MES}-30`, total: { 1: 340, 2: 505.1, 3: 290.2 }[businessId]! })),
    compras: [], carta: [], cargaCarta: new Map(), atelier: [], atelierArchivadas: new Set(), preciosAtelier: {}, cambiosAtelier: new Map(),
    trabajadores: [{ id: "u1", dni: DNI, businessId: 2, cargo: "salon", jornada: "medio_turno", horasSemanales: 24, creado: "2026-01-01" }],
    horas: [{ dni: DNI, businessId: 2, mes: MES, horas: 96 }],
    planes: [], metasVenta: new Set(), metasEbitda: new Set(), saldos: [{ businessId: 2, fecha: `${MES}-10`, cuenta: "Banco", saldo: 0 }], deudas: [], entreSedes: [], prestamoSocio: null, cierres: [], pausados: [],
  };
}
