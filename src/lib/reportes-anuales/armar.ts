/**
 * Reportes anuales · arma las hojas del Excel con lo ya leído. Puro: ni base de datos ni sesión.
 * Una hoja sin permiso no se arma: ni siquiera vacía.
 */

import type { ObjetivosAnio } from "@/app/actions/objetivos";
import { estadoEnCarta } from "@/lib/carta-xlsx";
import { DIAS_ESPERADOS } from "@/lib/kpis/config-sedes";
import { sumarDias } from "@/lib/kpis/venta-del-dia";
import { esDiaCerrado } from "@/lib/meta-diaria";
import { ventaBaseDe } from "@/lib/objetivos-presupuesto";
import { armarCartaAtelier } from "@/lib/productos/carta-atelier";
import { cambiosDePrecio, montoCompra, precioPorUnidad } from "./compras";
import {
  controlCostos, controlDias, controlDuplicados, controlGastos, controlMesCompleto, controlPresupuesto, controlProductos, controlSinClasificar, controlVentaMensual, type FilaControl,
} from "./control";
import { filasCostos, productosPorRevisar, type FilaCosto } from "./costos";
import { estadosDe } from "./estados";
import { finDelMes, mesesConDatos, sedesDe } from "./filtro";
import { filasGastos, resultadoDelGrupo, resultadoDeSede, type FilaGasto, type FilaResultado } from "./gastos";
import type { Base, Meses } from "./leer";
import { compararConEbitda, fechaFinal, filasPresupuesto, proximaCuota } from "./plan";
import { filasPlanilla } from "./planilla";
import { INICIO_PRECIOS, MESES_PLAN, NO_DISPONIBLE, nombreSede, r2, sumar, type Celda, type Columna, type EstadoReporte, type Filtro, type Hoja, type Permisos } from "./tipos";
import { canalDe, eleccionPorDia, filasVentas, precioPromedio, type FilaVenta } from "./ventas";

export type Libro = { hojas: Hoja[]; estados: EstadoReporte[]; filtro: Filtro; notas: string[] };

const si = (b: boolean) => (b ? "Sí" : "No");
const col = (titulo: string, tipo: Columna["tipo"] = "texto", ancho?: number): Columna => ({ titulo, tipo, ancho });

export function costosDe(b: Base): FilaCosto[] {
  const carta = b.carta.map((p) => ({
    ref: p.ref, nombre: p.nombre, seccion: p.seccion, origen: p.origen, precio: p.precio, costo: p.costo, costoInsumos: p.costoInsumos,
    estado: estadoEnCarta(p), actualizado: p.actualizadoEl ?? b.cargaCarta.get(p.ref) ?? null,
  }));
  const atelier = armarCartaAtelier(b.atelier, b.atelierArchivadas, b.preciosAtelier).map((a) => ({
    ref: a.ref, cartaRef: b.preciosAtelier[a.ref]?.cartaRef ?? null, nombre: a.nombre, categoria: a.categoria, costo: a.costo,
    interno: a.cafeterias?.precio ?? null, b2b: a.b2b?.precio ?? null, publico: a.publico, actualizado: b.cambiosAtelier.get(a.ref) ?? null,
  }));
  return filasCostos(carta, atelier);
}

function ventasDe(b: Base, f: Filtro): FilaVenta[] {
  const meses = mesesConDatos(f, b.hoy);
  return sedesDe(f).flatMap((s) => {
    const x = b.fuentes.get(s.id)!;
    const todo = { byte: [...x.byte, ...(x.despues?.byte ?? [])], kelly: [...x.kelly, ...(x.despues?.kelly ?? [])], registro: [...x.registro, ...(x.despues?.registro ?? [])] };
    return filasVentas({
      businessId: s.id, dias: eleccionPorDia(todo, meses), reporte: new Map(b.reporteDia.filter((r) => r.businessId === s.id).map((r) => [r.date, r])),
      byte: new Map(x.byte.map((r) => [r.date, r.total])), cambios: b.cambios.filter((c) => c.businessId === s.id),
    });
  }).sort((p, q) => p.fecha.localeCompare(q.fecha) || p.businessId - q.businessId);
}

/** Los días que la sede no atendió, con su motivo. */
function cerradosDe(b: Base, id: number, dias: string[]): Map<string, string> {
  const out = new Map(b.pausados.filter((p) => p.businessId === id && esDiaCerrado(p.motivo)).map((p) => [p.fecha, p.motivo]));
  for (const c of b.cierres) if (c.businessId === id) for (const d of dias) if (d >= c.desde && d <= c.hasta) out.set(d, c.motivo);
  return out;
}

const celdaObjetivo = (o: ObjetivosAnio | null, id: number, mes: string) => o?.trimestres.flatMap((t) => t.sedes).filter((s) => s.businessId === id).flatMap((s) => s.celdas).find((c) => c.mes === mes) ?? null;
const pct = (n: number | null | undefined) => (n === null || n === undefined ? null : n / 100);

export function armarLibro(b: Base, m: Meses, f: Filtro, permisos: Permisos): Libro {
  const sedes = sedesDe(f), meses = mesesConDatos(f, b.hoy), actual = b.hoy.slice(0, 7);
  const costos = costosDe(b), ventas = ventasDe(b, f);
  const gastosDe = new Map<string, FilaGasto[]>(m.meses.map((x) => [`${x.businessId}|${x.mes}`, filasGastos(x.datos, m.partes)]));
  const gastos = [...gastosDe.values()].flat().sort((p, q) => p.fecha.localeCompare(q.fecha) || p.businessId - q.businessId);
  const ventaMes = (id: number, mes: string) => {
    const xs = ventas.filter((v) => v.businessId === id && v.fecha.startsWith(mes));
    return xs.length ? sumar(xs.map((x) => x.total)) : null;
  };
  const hojas: Hoja[] = [];

  hojas.push({
    nombre: "1 Ventas diarias", clave: "ventas", columnaFecha: 0,
    columnas: [col("Fecha", "fecha"), col("Sede"), col("Venta total", "monto"), col("Pedidos", "numero"), col("Descuentos", "monto"), col("Origen del dato"), col("Corregido a mano", "texto", 14), col("Valor original", "monto"), col("Observación", "texto", 60)],
    filas: ventas.map((v) => [v.fecha, nombreSede(v.businessId), v.total, v.pedidos, v.descuentos, v.origen, v.corregido, v.original, v.detalle || null]),
    origen: "byte_ventas_efectiva, byte_sales_daily, upselling_daily, daily_records, venta_diaria_cambios",
    observaciones: [
      "Es la venta oficial del sistema: compara Byte, el Excel y lo que anota el administrador.",
      "Llega hasta ayer: el día en curso no cuenta.",
      "Pedidos y descuentos solo existen en los días con reporte de Byte.",
      "El sistema guarda quién corrige una venta desde el 01/11/2026. Antes de esa fecha, un registro manual dice «No disponible».",
    ],
  });

  hojas.push({
    nombre: "2 Ventas por producto", clave: "productos", columnaFecha: 0,
    columnas: [col("Mes"), col("Sede"), col("Nombre en Byte", "texto", 36), col("Producto", "texto", 32), col("Categoría", "texto", 22), col("Unidades", "numero"), col("Precio unitario", "precio"), col("Venta total", "monto"), col("Canal", "texto", 24)],
    filas: b.productos.map((p) => [p.mes, nombreSede(p.businessId), p.nombreByte, p.producto, p.categoria, p.unidades, precioPromedio(p.venta, p.unidades), r2(p.venta), canalDe(p)]),
    origen: "product_month_sales, products",
    observaciones: [
      "El precio unitario es el promedio del mes: venta entre unidades.",
      "Producto y categoría van vacíos cuando el nombre de Byte no está enlazado con el catálogo.",
      "En Atelier el canal sale del prefijo de Byte: Y- cafeterías, P- B2B. Sin prefijo dice «Sin canal en Byte».",
    ],
  });

  hojas.push({
    nombre: "3 Gastos", clave: "gastos", columnaFecha: 0,
    columnas: [
      col("Fecha", "fecha"), col("Mes"), col("Sede"), col("Categoría", "texto", 26), col("Descripción", "texto", 50), col("Proveedor", "texto", 28), col("Monto", "monto"), col("Tipo"), col("Entra en el EBITDA", "texto", 12),
      col("Por qué no entra", "texto", 40), col("Medio de pago", "texto", 18), col("Compartido", "texto", 12), col("Total pagado (compartido)", "monto"), col("Parte Atelier", "monto"), col("Parte Fonavi", "monto"), col("Parte Centro", "monto"), col("Devolución", "texto", 12),
    ],
    filas: gastos.map((g) => [
      g.fecha, g.mes, nombreSede(g.businessId), g.categoria, g.descripcion, g.proveedor, g.monto, g.tipo, si(g.entra), g.motivo || null, g.medio || null, si(g.compartido),
      g.pagado, g.partes?.atelier ?? null, g.partes?.fonavi ?? null, g.partes?.centro ?? null, si(g.devolucion),
    ]),
    origen: "expenses, bank_income_items (devoluciones)",
    observaciones: [
      "Para sumar usa solo la columna Monto: en un gasto compartido ya es la parte de la sede que lo registró.",
      "Las devoluciones de otras sedes o personas van en negativo, igual que las resta el sistema.",
      "Lo «Sin clasificar» no se decidió: dice «No» en el EBITDA y va aparte en la hoja 4.",
      "El proveedor sale del texto del gasto. Vacío = el texto no lo dice.",
      "En planilla se quitó el nombre del trabajador, por privacidad.",
      "El débito «préstamo vehicular» de Atelier y «SUELDO JUANI & JAHNN» van como planilla.",
    ],
  });

  // Hoja 4: cada sede, y el grupo solo cuando se piden las tres.
  const resultado: FilaResultado[] = [];
  for (const mes of meses) {
    const delMes = m.meses.filter((x) => x.mes === mes).map((x) => resultadoDeSede({
      mes, nombre: x.sede, ventas: ventaMes(x.businessId, mes), filas: gastosDe.get(`${x.businessId}|${mes}`) ?? [], cifras: x.cifras, sistema: x.ebitdaSistema, terminado: mes < actual,
    }));
    resultado.push(...delMes, ...(f.sede === null ? resultadoDelGrupo(mes, delMes, m.ebitdaGrupo.get(mes) ?? null) : []));
  }
  hojas.push({
    nombre: "4 Resultado mensual", clave: "resultado", columnaFecha: 0,
    columnas: [
      col("Mes"), col("Sede", "texto", 20), col("Ventas", "monto"), col("Costo de insumos", "monto"), col("Margen bruto", "monto"), col("Planilla", "monto"), col("Otros gastos fijos", "monto"), col("Otros gastos variables", "monto"), col("Gastos sin clasificar", "monto"),
      col("EBITDA (S/)", "monto"), col("EBITDA (%)", "pct"), col("Gastos fuera del EBITDA", "monto"), col("Utilidad neta", "monto"), col("EBITDA que muestra el sistema", "monto"), col("Diferencia", "monto"), col("Margen bruto del sistema", "monto"), col("Observación", "texto", 70),
    ],
    filas: resultado.map((r) => [r.mes, r.nombre, r.ventas, r.insumos, r.margenInsumos, r.planilla, r.otrosFijos, r.otrosVariables, r.sinClasificar, r.ebitda, r.ebitdaPct, r.fuera, r.utilidad, r.sistema, r.diferencia, r.margenSistema, r.detalle || null]),
    origen: "Hojas 1 y 3. La comparación usa las mismas cuentas de Reportes.",
    observaciones: [
      "EBITDA = ventas − gastos variables − gastos fijos. Lo sin clasificar no se resta.",
      "Costo de insumos = INSUMOS + PRODUCTOS ATELIER. Margen bruto = ventas − costo de insumos.",
      "El margen bruto del sistema resta todos los gastos variables, no solo los insumos: va en su propia columna.",
      "Utilidad neta = EBITDA − sin clasificar − impuestos. Las cuotas, el ahorro y las inversiones no se restan, igual que en Reportes.",
      "Un mes sin terminar no lleva EBITDA: faltan gastos por cargar.",
      f.sede === null ? "«Grupo sin duplicar» sí se puede: quita lo que las cafeterías le pagaron a Atelier, de las ventas y de las compras. Solo sale en meses cerrados." : "Las filas del grupo solo salen con las tres sedes elegidas.",
      "Las filas «Suma de sedes» y «Grupo sin duplicar» repiten a las sedes: no las sumes con ellas.",
    ],
  });

  // Hoja 5: lo comprado con cantidad (Control de Caja) y los gastos de insumos, que solo tienen monto.
  const enFiltro = (fecha: string) => fecha.slice(0, 7) >= f.desde && fecha.slice(0, 7) <= f.hasta;
  const compras: Celda[][] = [
    ...b.compras.filter((c) => enFiltro(c.fecha)).map((c): Celda[] => [c.fecha, nombreSede(c.businessId) || null, c.insumo, c.proveedor, c.cantidad, c.unidad, precioPorUnidad(c), montoCompra(c), "Compra con cantidad"]),
    ...gastos.filter((g) => g.categoria === "INSUMOS" && !g.devolucion && g.monto !== 0).map((g): Celda[] => [g.fecha, nombreSede(g.businessId), g.descripcion, g.proveedor, null, NO_DISPONIBLE, null, g.monto, "Gasto sin cantidad"]),
  ].sort((p, q) => String(p[0]).localeCompare(String(q[0])));
  hojas.push({
    nombre: "5 Compras de insumos", clave: "compras", columnaFecha: 0,
    columnas: [col("Fecha", "fecha"), col("Sede"), col("Insumo", "texto", 46), col("Proveedor", "texto", 28), col("Cantidad", "numero"), col("Unidad", "texto", 14), col("Precio por unidad", "precio"), col("Monto total", "monto"), col("Tipo de registro", "texto", 22)],
    filas: compras, origen: "proveedor_precios, proveedor_productos, proveedores; expenses (categoría INSUMOS)",
    observaciones: [
      "«Compra con cantidad» viene de Control de Caja. «Gasto sin cantidad» viene del Excel: solo guarda el monto.",
      "No sumes los dos tipos juntos: una misma compra puede estar en ambos.",
      "Las compras de cafeterías a Atelier no van aquí: están en la hoja 3 como PRODUCTOS ATELIER.",
      "Los precios solo cotizados no son compras y no se incluyen.",
    ],
  });

  hojas.push({
    nombre: "6 Cambio de precio", clave: "precios", columnaFecha: null,
    columnas: [col("Insumo", "texto", 34), col("Unidad", "texto", 14), col("Gasto total", "monto"), col("Compras", "numero"), col("Precio inicial", "precio"), col("Qué es el precio inicial", "texto", 26), col("Fecha inicial", "fecha"), col("Precio más reciente", "precio"), col("Fecha más reciente", "fecha"), col("Cambio (%)", "pct"), col("Observación", "texto", 50)],
    filas: cambiosDePrecio(b.compras, INICIO_PRECIOS).map((c) => [
      c.insumo, c.unidad, c.gasto, c.compras, c.precioBase ?? NO_DISPONIBLE, c.base, c.fechaBase, c.precioUltimo ?? NO_DISPONIBLE, c.fechaUltimo, c.cambio ?? NO_DISPONIBLE, c.detalle || null]),
    origen: "proveedor_precios, proveedor_productos",
    observaciones: [
      "Los 20 insumos con más gasto desde abril de 2026, entre las compras que tienen cantidad. No sigue el filtro de meses.",
      "El resto del gasto en insumos solo tiene monto, así que este orden puede no ser el de todo el gasto.",
      "Precio inicial = promedio de abril; si no hubo compras en abril, la primera compra registrada.",
      "Cada insumo se compara solo con la misma unidad de medida.",
      "Control de Caja no separa insumos de otras compras: puede aparecer un empaque o una reparación.",
    ],
  });

  hojas.push({
    nombre: "7 Costos y precios", clave: "costos", columnaFecha: 13,
    columnas: [
      col("Código"), col("Producto", "texto", 36), col("Categoría", "texto", 22), col("Sede de origen", "texto", 14), col("Tipo", "texto", 26), col("Costo de insumos", "precio"), col("Precio interno Atelier → cafeterías", "precio"), col("Precio B2B", "precio"), col("Precio al público", "precio"),
      col("Margen de Atelier", "pct"), col("Margen B2B", "pct"), col("Margen de la cafetería", "pct"), col("Activo en la carta", "texto", 12), col("Última actualización", "fecha"), col("Estado", "texto", 24),
    ],
    filas: costos.map((c) => [c.ref, c.producto, c.categoria, c.origen, c.tipo, c.costoInsumos, c.interno, c.b2b, c.publico, c.margenAtelier, c.margenB2B, c.margenCafeteria, si(c.activo), c.actualizado, c.estado]),
    origen: "recetas_sistema, costos_carta, carta_sistema, precios_internos, precios_b2b, product_month_sales (precio B2B de Byte)",
    observaciones: [
      "Es la foto de hoy: no sigue los filtros de sede ni de meses.",
      "Margen = (precio − costo) / precio. El de Atelier usa el precio interno; el de la cafetería, el precio al público.",
      "El sistema no guarda si los precios incluyen IGV, así que no se puede confirmar.",
      "«Cafeterías» = se prepara o se revende en Fonavi y Centro, que comparten la carta.",
    ],
  });

  if (permisos.planilla) {
    const falta = (n: number) => Array.from({ length: n }, () => NO_DISPONIBLE);
    hojas.push({
      nombre: "8 Planilla", clave: "planilla", columnaFecha: 0,
      columnas: [
        col("Mes"), col("Código"), col("Sede"), col("Cargo", "texto", 22), col("Régimen laboral", "texto", 16), col("Tipo de jornada", "texto", 16), col("Horas semanales", "numero"), col("Horas del mes", "numero"),
        ...["Sueldo básico", "Asignación familiar", "Bonos", "Descuentos", "EsSalud y otros aportes", "Costo total empresa"].map((t) => col(t, "monto", 16)),
      ],
      filas: filasPlanilla(b.trabajadores, b.horas, sedes.map((s) => s.id), meses).map((p) => [p.mes, p.codigo, nombreSede(p.businessId), p.cargo, NO_DISPONIBLE, p.jornada, p.horasSemanales, p.horasMes, ...falta(6)]),
      origen: "staff, staff_month_hours",
      observaciones: [
        "Sin nombres, DNI, cuentas, teléfonos ni datos de salud. Cada código es la misma persona en todos los meses y sedes.",
        "Régimen, sueldo, asignación familiar, bonos, descuentos y aportes están en el sistema de Planilla, no en Cash Control.",
        "El total pagado en planilla por mes está en la hoja 4.",
      ],
    });
  }

  const control: FilaControl[] = [];
  if (permisos.metas) {
    const plan: Celda[][] = [], comparacion: Celda[][] = [];
    for (const mes of MESES_PLAN) for (const s of sedes) {
      const p = b.planes.find((x) => x.businessId === s.id && x.mes === mes);
      const real = m.realPlan.get(`${s.id}|${mes}`) ?? null;
      const c = celdaObjetivo(m.objetivos, s.id, mes), e = m.objetivos?.ebitda[`${s.id}|${mes}`] ?? null;
      const meta = c?.meta ?? null;
      const filas = filasPresupuesto(p?.lineas ?? [], ventaBaseDe(p?.cab?.ventaEsperada ?? null, real?.venta ?? null, mes < actual), real?.gasto ?? null);
      const cab: Celda[] = [mes, s.nombre, c?.anioPasado.vendido ?? null, meta, pct(e?.meta), pct(e?.margenMeta), pct(e?.utilidadMeta)];
      const estado = !p?.lineas.length ? "Sin presupuesto" : p.cab?.aprobadoEl ? "Aprobado" : "Borrador";
      if (filas.length === 0) plan.push([...cab, null, null, null, null, null, estado]);
      for (const x of filas) plan.push([...cab, x.categoria, si(x.entra), x.presupuestado, x.gastado, x.saldo, estado]);
      const cmp = compararConEbitda(meta, e?.meta ?? null, filas);
      comparacion.push([mes, s.nombre, meta, pct(e?.meta), cmp.maximo, cmp.presupuesto, cmp.diferencia, p?.cab?.ventaEsperada ?? null, c?.anioPasado.estimado ? "La venta 2026 es estimada" : null]);
      control.push(controlPresupuesto(s.nombre, mes, cmp));
    }
    const origen = "Objetivos mensuales, metas_ebitda, ventas_anio_pasado_manual, presupuesto_mes";
    hojas.push({
      nombre: "9 Metas y presupuesto", clave: "metas", columnaFecha: 0,
      columnas: [
        col("Mes"), col("Sede"), col("Venta 2026", "monto"), col("Meta 2027", "monto"), col("EBITDA objetivo", "pct"), col("Margen bruto objetivo", "pct"), col("Utilidad neta objetivo", "pct"), col("Categoría de presupuesto", "texto", 28),
        col("Entra en el EBITDA", "texto", 12), col("Presupuestado", "monto"), col("Gastado", "monto"), col("Saldo", "monto"), col("Estado del presupuesto", "texto", 18),
      ],
      filas: plan, origen,
      observaciones: [
        "Siempre enero a marzo de 2027: no sigue el filtro de meses.",
        "Venta, meta y objetivos se repiten en cada categoría. Para sumarlos usa la hoja 9b.",
        "La utilidad neta objetivo no se guarda: Objetivos la calcula como EBITDA objetivo menos los impuestos de los últimos meses.",
        "Gastado y saldo van vacíos hasta que empiece el mes.",
      ],
    }, {
      nombre: "9b Meta contra presupuesto", clave: "metas", columnaFecha: 0,
      columnas: [col("Mes"), col("Sede"), col("Meta 2027", "monto"), col("EBITDA objetivo", "pct"), col("Gasto máximo permitido", "monto"), col("Presupuesto que entra en el EBITDA", "monto"), col("Diferencia", "monto"), col("Venta esperada del presupuesto", "monto"), col("Observación", "texto", 30)],
      filas: comparacion, origen,
      observaciones: [
        "Gasto máximo = meta × (1 − EBITDA objetivo). Diferencia negativa = el presupuesto se pasa.",
        "Las categorías en % se calculan sobre la venta esperada del presupuesto, no sobre la meta.",
      ],
    });
  }

  if (permisos.cajaDeudas) {
    hojas.push({
      nombre: "10 Caja", clave: "caja", columnaFecha: 0,
      columnas: [col("Fecha", "fecha"), col("Sede"), col("Cuenta o caja", "texto", 24), col("Saldo", "monto")],
      filas: b.saldos.map((s) => [s.fecha, nombreSede(s.businessId), s.cuenta, r2(s.saldo)]),
      origen: "sede_balances, fondos_mutuos_saldo, daily_records",
      observaciones: ["Solo hay fila en los días en que alguien anotó el saldo.", "Los saldos de una sede no se suman entre fechas."],
    });
    const deudas: Celda[][] = b.deudas.map((d) => [
      nombreSede(d.businessId), d.nombre, d.acreedor ?? NO_DISPONIBLE, d.montoOriginal ?? NO_DISPONIBLE, d.saldo ?? NO_DISPONIBLE, d.cuota ?? "Sin cuota definida", proximaCuota(d, b.hoy), fechaFinal(d),
      [d.saldado ? "Pagada." : "", d.faltaDato.length ? `Falta: ${d.faltaDato.join(", ")}.` : "", d.cuotasAnteriores > 0 ? "Las cuotas anteriores a abril de 2026 se cuentan por calendario." : "", d.incluyeIntereses === null ? "No se sabe si incluye intereses." : ""].filter(Boolean).join(" ") || null,
    ]);
    for (const p of b.entreSedes) deudas.push([p.deudor, "Préstamo entre sedes", p.prestamista, p.prestado, p.pendiente, p.cuota ?? "Sin cuota definida", p.proxima, null, p.saldado ? "Pagada." : p.cuotasFaltan !== null ? `Cuotas que faltan: ${p.cuotasFaltan}.` : null]);
    if (b.prestamoSocio) deudas.push(["Atelier", "Préstamo del socio", "Socio", r2(b.prestamoSocio.prestado), r2(b.prestamoSocio.prestado - b.prestamoSocio.devuelto), "Sin cuota definida", null, null, "Suma de todos los préstamos menos lo devuelto."]);
    hojas.push({
      nombre: "10b Deudas", clave: "caja", columnaFecha: null,
      columnas: [col("Sede"), col("Deuda", "texto", 32), col("Acreedor", "texto", 26), col("Monto original", "monto"), col("Saldo pendiente", "monto"), col("Cuota mensual", "monto", 18), col("Próxima cuota", "fecha"), col("Fecha final", "fecha"), col("Observación", "texto", 60)],
      filas: deudas, origen: "financiamientos, expenses, bank_income_items",
      observaciones: ["Es la foto de hoy: no sigue el filtro de meses.", "La próxima cuota y la fecha final salen del día de pago y del número de cuotas."],
    });
  }

  // Hoja 11: las revisiones.
  const ayer = sumarDias(b.hoy, -1);
  const revisiones: FilaControl[] = [];
  for (const mes of meses) for (const s of sedes) {
    const k = `${s.id}|${mes}`, x = m.meses.find((y) => y.mes === mes && y.businessId === s.id)!, filas = gastosDe.get(k) ?? [];
    const diaria = ventaMes(s.id, mes), base = b.gastosMes.find((g) => g.businessId === s.id && g.mes === mes);
    const enReportes = x.cifras.ventas === null ? null : r2(x.cifras.ventas + x.cifras.ventasPosteriores);
    const fin = finDelMes(mes) < ayer ? finDelMes(mes) : ayer;
    const dias: string[] = [];
    for (let d = `${mes}-01`; d <= fin; d = sumarDias(d, 1)) dias.push(d);
    const manual = m.ventaManual.get(k);
    revisiones.push(
      controlVentaMensual(s.nombre, mes, diaria, enReportes, "Reportes"),
      // Sin ventas en ningún lado ya lo dice la línea de arriba.
      ...(diaria !== null || m.ventaMetas.has(k) ? [controlVentaMensual(s.nombre, mes, diaria, m.ventaMetas.get(k) ?? null, "Metas y bonos")] : []),
      ...(manual ? [controlVentaMensual(s.nombre, mes, diaria, manual.monto, "escrita en Objetivos")] : []),
      controlProductos(s.nombre, mes, b.productos.some((p) => p.businessId === s.id && p.mes === mes) ? sumar(b.productos.filter((p) => p.businessId === s.id && p.mes === mes).map((p) => p.venta)) : null, diaria),
      controlGastos(s.nombre, mes, filas, base?.total ?? 0),
      controlDias({ sede: s.nombre, mes, dias, conVenta: new Set(ventas.filter((v) => v.businessId === s.id).map((v) => v.fecha)), cerrados: cerradosDe(b, s.id, dias), esperados: DIAS_ESPERADOS[s.id] ?? [0, 1, 2, 3, 4, 5, 6] }),
      ...controlDuplicados(s.nombre, mes, filas),
      controlSinClasificar(s.nombre, mes, filas),
      controlMesCompleto(s.nombre, mes, diaria, filas.length, base?.ultimo ?? null, mes === actual),
    );
  }
  const todas = [...revisiones, ...controlCostos(productosPorRevisar(costos)), ...control]
    .sort((p, q) => p.revision.localeCompare(q.revision, "es", { numeric: true }) || p.mes.localeCompare(q.mes));
  hojas.push({
    nombre: "11 Control", clave: "control", columnaFecha: 1,
    columnas: [col("Sede"), col("Mes"), col("Revisión", "texto", 52), col("Resultado"), col("Diferencia", "monto"), col("Detalle", "texto", 90)],
    filas: todas.map((c) => [c.sede || null, c.mes || null, c.revision, c.resultado, c.diferencia, c.detalle || null]),
    origen: "Las hojas de este archivo y las pantallas del sistema",
    observaciones: [
      "«Revisar» no es un error seguro: es un punto para mirar.",
      "En posibles duplicados, empieza por los que dicen «Descripción repetida».",
      "En la revisión 4 la diferencia es el número de días. En las demás son soles.",
      "En planilla no se buscan duplicados: dos sueldos iguales el mismo día son normales.",
    ],
  });

  const estados = estadosDe(b, f, permisos, costos).map((e) => (e.clave === "control" ? { ...e, motivo: `${todas.filter((c) => c.resultado === "Revisar").length} puntos por revisar de ${todas.length}.` } : e));
  return {
    hojas, estados, filtro: f,
    notas: [
      "Vacío = no hay dato. Cero = el valor real es cero.",
      "Los números salen tal como están en Cash Control. No se ajustó ni se estimó ninguno.",
      "Los precios: el sistema no guarda si incluyen IGV.",
    ],
  };
}
