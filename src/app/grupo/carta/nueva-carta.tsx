"use client";

/**
 * La carta → «Cuadro de precios» (pedido de Jahnn, 15-dic-2026; primero se llamó «Nueva carta»): el cuadro para armar los precios de la próxima carta.
 * Arranca con el «Subir precio → X» de La carta; cada precio se puede cambiar. Muestra cuánto deja cada cambio en
 * Fonavi y en Centro, el EBITDA de cada sede contra su meta y cómo aguantan los precios un alza de insumos.
 * SOLO SIMULA: no guarda nada en la base. Lo escrito se recuerda en este navegador. Motor: lib/productos/nueva-carta.ts.
 */

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { getMenusDeCartaPorSede } from "@/app/actions/productos-panorama";
import { getPartidaCafeterias, type PartidaCafeteria } from "@/app/actions/palancas";
import { getDatosAlertaCosto, type DatosAlertaCosto } from "@/app/actions/alerta-costo";
import { sincronizarConControlCaja } from "@/app/actions/proveedores";
import { alertaPorCosto, MESES_RONDA, proximaRonda, restarDias, revisarRegla, TOPE_REGLA_PCT, UMBRAL_ALZA_PCT, VENTANA_DIAS, type AlertaCosto } from "@/lib/productos/alerta-costo";
import { Segmentado } from "@/components/productos/ui";
import { armarCarta, type MenuCarta, type ProductoEnCarta } from "@/lib/productos/carta-menu";
import type { OrdenCarta } from "@/lib/productos/carta-orden";
import {
  calcularNuevaCarta, categoriasCarta, ESCENARIOS_CAIDA_NC, preciosPorCategoria, TOPE_CATEGORIA, ESCENARIOS_INSUMOS, leerPrecio, nivelDe, preciosPorNiveles, preciosSugeridos, resumenSalida, salidasSugeridas, sugerenciaSalida, TEXTO_NIVEL, TEXTO_SALIDA,
  type FilaNuevaCarta, type ProductoNuevaCarta, type ResumenNuevaCarta,
} from "@/lib/productos/nueva-carta";

const CLAVE = "yayis:nueva-carta:precios";
const CLAVE_SALEN = "yayis:nueva-carta:salen";
const CLAVE_CATEGORIAS = "yayis:nueva-carta:metas-seccion";
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];

const precioCarta = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));
const soles = (n: number) => `S/ ${Math.round(n).toLocaleString("es-PE")}`;
const conSigno = (n: number) => `${n >= 0 ? "+" : "−"}${soles(Math.abs(n))}`;
const pts = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;
const mesTexto = (m: string | null) => (m ? `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : "");
const sol2 = (n: number) => `S/ ${n.toFixed(2)}`;
/** «CAFÉ CALIENTE» → «Café caliente». */
const nombreSeccion = (t: string) => t.charAt(0) + t.slice(1).toLocaleLowerCase("es-PE");
const un = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1));

function leerGuardados(): Record<string, number> | null {
  try {
    const t = window.localStorage.getItem(CLAVE);
    const v = t ? JSON.parse(t) : null;
    return v && typeof v === "object" ? (v as Record<string, number>) : null;
  } catch { return null; }
}

function leerMetasCategoria(): Record<string, number> {
  try {
    const t = window.localStorage.getItem(CLAVE_CATEGORIAS);
    const v = t ? JSON.parse(t) : null;
    return v && typeof v === "object" ? (v as Record<string, number>) : {};
  } catch { return {}; }
}

function leerSalen(): Set<string> | null {
  try {
    const t = window.localStorage.getItem(CLAVE_SALEN);
    const v = t ? JSON.parse(t) : null;
    return Array.isArray(v) ? new Set(v.filter((x) => typeof x === "string")) : null;
  } catch { return null; }
}

export function NuevaCarta({ productos, orden, onAbrir }: { productos: ProductoEnCarta[]; orden: OrdenCarta; onAbrir: (ref: string) => void }) {
  const [menus, setMenus] = useState<{ juntas: Map<string, MenuCarta>; f: Record<string, MenuCarta>; c: Record<string, MenuCarta> } | null>(null);
  const [partidas, setPartidas] = useState<PartidaCafeteria[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [datosAlerta, setDatosAlerta] = useState<DatosAlertaCosto | null>(null);
  const [precios, setPrecios] = useState<Record<string, number> | null>(null);
  const [insumosPct, setInsumosPct] = useState<number>(0);
  const [caidaPct, setCaidaPct] = useState<number>(0);
  const [ver, setVer] = useState<"cambia" | "sale" | "toda">("cambia");
  // Qué sale de la carta (16-dic-2026): arranca con la sugerencia; Jahnn decide producto por producto.
  const [salen, setSalen] = useState<Set<string> | null>(null);
  // Lo que Jahnn tocó se queda a la vista en «Lo que cambia» aunque lo deje igual que hoy (15-dic-2026).
  const [tocados, setTocados] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let vivo = true;
    // Una tras otra: las server actions de un cliente van en fila.
    void (async () => {
      const m = await getMenusDeCartaPorSede();
      if (!vivo) return;
      if (!m.ok) { setError(m.error); return; }
      setMenus({ juntas: new Map(Object.entries(m.juntas)), f: m.fonavi, c: m.centro });
      const p = await getPartidaCafeterias();
      if (!vivo) return;
      if (p.ok) setPartidas(p.data); else setError(p.error);
      // La alerta por costo no frena el cuadro: si falla, solo no se muestra. Antes trae las compras nuevas de
      // Control de Caja (como mucho una vez por hora, igual que Precios de compra).
      await sincronizarConControlCaja({ siHaceFalta: true }).catch(() => null);
      if (!vivo) return;
      const a = await getDatosAlertaCosto();
      if (vivo && a.ok) setDatosAlerta(a.datos);
    })();
    return () => { vivo = false; };
  }, []);

  // La carta de mesa (sin temporada ni mostrador), con la sugerencia de Fonavi + Centro juntas.
  const base = useMemo<ProductoNuevaCarta[] | null>(() => {
    if (!menus) return null;
    const carta = armarCarta(productos, menus.juntas, orden);
    return carta.secciones.flatMap((s) => s.lineas.map((l) => ({
      ref: l.ref, nombre: l.nombre, seccion: s.seccion, titulo: s.titulo, precio: l.precio!,
      costo: l.costoInsumos != null && l.costoInsumos > 0 ? l.costoInsumos : null, metaPct: l.metaPct,
      unidades: { 2: menus.f[l.ref]?.unidadesSemana ?? 0, 3: menus.c[l.ref]?.unidadesSemana ?? 0 },
      sugerido: l.veredicto === "subir" ? l.precioSugerido : null,
      veredicto: l.veredicto,
    })));
  }, [productos, menus, orden]);

  // Los precios: lo guardado en este navegador o, la primera vez, la sugerencia.
  useEffect(() => {
    if (!base || precios) return;
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- arranque único cuando llega la carta */
    setPrecios(leerGuardados() ?? preciosSugeridos(base));
  }, [base, precios]);
  useEffect(() => {
    if (!base || salen) return;
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- arranque único cuando llega la carta */
    setSalen(leerSalen() ?? new Set(salidasSugeridas(base)));
  }, [base, salen]);
  useEffect(() => {
    if (salen) try { window.localStorage.setItem(CLAVE_SALEN, JSON.stringify([...salen])); } catch { /* sin espacio: solo no se recuerda */ }
  }, [salen]);
  useEffect(() => {
    if (precios) try { window.localStorage.setItem(CLAVE, JSON.stringify(precios)); } catch { /* sin espacio: solo no se recuerda */ }
  }, [precios]);

  const calculo = useMemo(() => {
    if (!base || !precios || !partidas || !salen) return null;
    // Lo que sale no sube: su precio nuevo no cuenta.
    const efectivos = Object.fromEntries(Object.entries(precios).filter(([ref]) => !salen.has(ref)));
    return calcularNuevaCarta(base, efectivos, partidas, { insumosPct, caidaPct });
  }, [base, precios, partidas, salen, insumosPct, caidaPct]);
  const salida = useMemo(() => (base && salen ? resumenSalida(base, salen) : null), [base, salen]);
  const alerta = useMemo(() => (base && datosAlerta
    ? alertaPorCosto(datosAlerta.fotos, datosAlerta.hoy, datosAlerta.insumos, base, new Map(datosAlerta.nombres), datosAlerta.compras)
    : null), [base, datosAlerta]);

  if (error) return <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>;
  if (!calculo || !base || !precios || !salen || !salida) {
    return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Leyendo las ventas de Fonavi y Centro… (tarda unos segundos)</p>;
  }

  const cambiar = (ref: string, texto: string, hoy: number) => {
    const v = leerPrecio(texto);
    if (v === null) return; // No es un precio: se queda el que estaba (la casilla lo vuelve a mostrar).
    setTocados((t) => new Set(t).add(ref));
    setPrecios((p) => {
      const n = { ...(p ?? {}) };
      if (Math.abs(v - hoy) < 1e-9) delete n[ref]; else n[ref] = v;
      return n;
    });
  };
  const alternarSale = (ref: string) => setSalen((s) => {
    const n = new Set(s ?? []);
    if (n.has(ref)) n.delete(ref); else n.add(ref);
    return n;
  });
  const cambian = calculo.filas.filter((f) => f.cambia);
  const filas = ver === "cambia" ? calculo.filas.filter((f) => f.cambia || tocados.has(f.ref) || salen.has(f.ref))
    : ver === "sale" ? calculo.filas.filter((f) => salen.has(f.ref) || sugerenciaSalida(f) !== null)
    : calculo.filas;
  const nombresSalen = calculo.filas.filter((f) => salen.has(f.ref)).map((f) => f.nombre);
  const secciones = [...Map.groupBy(filas, (f) => f.titulo).entries()];

  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-600 max-w-3xl">
        Arma los precios de la próxima carta y mira cuánto deja cada cambio en cada sede. Arranca con lo que La carta
        sugiere subir; escribe otro precio donde quieras. <b>Solo simula: la carta no cambia.</b> Lo que escribes se
        recuerda en este navegador. El precio real se fija en la ficha de cada producto.
      </p>

      {alerta && datosAlerta && <AlertaPorCosto a={alerta} d={datosAlerta} onAbrir={onAbrir} />}

      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div>
          <p className="text-xs font-medium text-gray-500 mb-1">Si los insumos suben</p>
          <Segmentado tamano="sm" opciones={ESCENARIOS_INSUMOS.map((v) => ({ valor: v, etiqueta: v === 0 ? "Como hoy" : `+${v}%` }))} valor={insumosPct as typeof ESCENARIOS_INSUMOS[number]} onChange={setInsumosPct} />
        </div>
        <div>
          <p className="text-xs font-medium text-gray-500 mb-1">Lo que sube se vende</p>
          <Segmentado tamano="sm" opciones={ESCENARIOS_CAIDA_NC.map((v) => ({ valor: v, etiqueta: v === 0 ? "Igual" : `−${v}%` }))} valor={caidaPct as typeof ESCENARIOS_CAIDA_NC[number]} onChange={setCaidaPct} />
        </div>
        <div className="flex gap-3 text-xs">
          <button type="button" onClick={() => { setPrecios(preciosSugeridos(base)); setTocados(new Set()); }} className="font-medium text-primary">Volver a la sugerencia</button>
          <button type="button" onClick={() => { setPrecios(preciosPorNiveles(base)); setTocados(new Set()); }} className="font-medium text-primary"
            title="Los «Subir precio» con su sugerencia; lo que se vende bien y está en meta, un paso de carta; las anclas y lo que se arregla con la receta quedan igual.">
            Subida por niveles
          </button>
          <button type="button" onClick={() => { setPrecios({}); setTocados(new Set()); }} className="font-medium text-gray-600">Todo como hoy</button>
        </div>
      </div>

      {/* Pedido de Jahnn (16-dic-2026): las socias quieren subir toda la carta; esto es la subida general, pero no pareja. */}
      <p className="text-xs text-gray-500 max-w-4xl -mt-2">
        <b>Subida por niveles:</b> los «Subir precio» van a su sugerencia. Lo que se vende bien y está en meta sube un paso
        de carta (S/ 0.50 bajo S/ 10, S/ 1 desde S/ 10). Las <b>anclas</b> (lo que el cliente compara con otros locales: agua,
        americano, jugos…) y lo que se arregla con la receta quedan igual.
      </p>

      <ReglaDeLaCasa filas={calculo.filas} hoy={datosAlerta?.hoy ?? null} />

      <SubidaPorCategoria base={base} salen={salen} insumosPct={insumosPct} onAplicar={(p) => { setPrecios(p); setTocados(new Set()); }} />

      <div className="grid gap-3 md:grid-cols-2">
        {calculo.sedes.map((s) => <TarjetaSede key={s.businessId} s={s} insumosPct={insumosPct} />)}
      </div>
      {calculo.sedes.length < 2 && <p className="text-xs text-amber-700">Falta una sede: no tiene 3 meses cerrados con el Excel.</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Segmentado tamano="sm" opciones={[
          { valor: "cambia" as const, etiqueta: `Lo que cambia (${cambian.length + salen.size})` },
          { valor: "sale" as const, etiqueta: `Qué sale (${salen.size})` },
          { valor: "toda" as const, etiqueta: `Toda la carta (${calculo.filas.length})` },
        ]} valor={ver} onChange={setVer} />
      </div>

      {/* Pedido de Jahnn (16-dic-2026): «no solo qué subir, también qué sacar». Plegado, con el resumen visible. */}
      <details className="rounded-2xl border border-gray-200/80 bg-white px-4 py-3">
        <summary className="cursor-pointer text-sm">
          <b>Salen de la carta: {salida.productos} productos</b>
          <span className="text-gray-500">
            {" "}· vendían {soles(salida.porSede[2]?.venta ?? 0)} al mes en Fonavi y {soles(salida.porSede[3]?.venta ?? 0)} en Centro
          </span>
        </summary>
        <div className="mt-2 space-y-2 text-xs text-gray-700 leading-relaxed max-w-4xl">
          {nombresSalen.length > 0 && <p>{nombresSalen.join(" · ")}</p>}
          <p>
            Arranca con la sugerencia del sistema: sale lo que se vende poco y deja poco frente al resto de la carta, lo que
            casi no se vende (menos de medio por semana) y lo que pasa la meta de insumos y se vende menos de 2 por semana.
            «4 semanas o sale» = se vende poco pero deja buen margen: primero se impulsa. «Ver en Byte» = Byte no le muestra
            ventas; casi siempre es el nombre sin enlazar. Lo que está en prueba no se toca. Usa el botón <b>Sale / Queda</b> de
            cada fila para decidir.
          </p>
          <p>
            El EBITDA de las tarjetas supone que el cliente pide otro producto de la carta. Si nadie lo reemplaza, se pierde
            como máximo lo que dejaban: {soles(salida.porSede[2]?.margen ?? 0)} al mes en Fonavi y {soles(salida.porSede[3]?.margen ?? 0)} en Centro
            (precio − insumos). Sacarlo de verdad se hace en la ficha del producto: «Retirar de la carta».
          </p>
          <button type="button" onClick={() => setSalen(new Set(salidasSugeridas(base)))} className="font-medium text-primary">Volver a la sugerencia de qué sale</button>
        </div>
      </details>

      {/* Pedido de Jahnn (15-dic-2026): «53% → 53%» no se entendía. La explicación vive en la pantalla y sigue al escenario. */}
      <div className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-700 leading-relaxed max-w-4xl">
        <b>Cómo leer «Insumos»:</b> de cada S/ 100 que paga el cliente, cuántos se van en ingredientes.
        El número de la <b>izquierda</b> es hoy (precio de hoy). El de la <b>derecha</b> es con tu precio nuevo
        {insumosPct > 0 ? <> <b>y los insumos {insumosPct}% más caros</b> (el escenario de arriba)</> : " y los insumos como hoy"}.
        {insumosPct > 0
          ? " Si los dos números se parecen, la subida de precio solo alcanza para pagar el alza de insumos: no ganas margen, solo no lo pierdes."
          : " Si baja, cada venta deja más."}
        {" "}<span className="text-red-700">Rojo</span> = pasa la meta del producto. Pasa el mouse sobre el % para ver la cuenta en soles.
      </div>

      <div className="overflow-x-auto rounded-2xl border border-gray-200/80 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Producto</th>
              <th className="px-2 py-2 text-right font-medium">Hoy</th>
              <th className="px-2 py-2 text-right font-medium">Nuevo</th>
              <th className="px-2 py-2 text-right font-medium" title="Costo de insumos ÷ precio. Con el escenario de insumos elegido.">Insumos<div className="normal-case tracking-normal font-normal text-[10px] text-gray-400">hoy → nuevo{insumosPct > 0 ? ` (+${insumosPct}%)` : ""}</div></th>
              <th className="px-2 py-2 text-right font-medium" title="Margen bruto por unidad = precio − insumos. Hoy → con el precio nuevo y el escenario de insumos elegido.">Margen</th>
              <th className="px-2 py-2 text-right font-medium" title="Unidades por semana: Fonavi · Centro">Por semana F · C</th>
              <th className="px-2 py-2 text-right font-medium">Fonavi al mes</th>
              <th className="px-2 py-2 text-right font-medium">Centro al mes</th>
              <th className="px-2 py-2 text-right font-medium" title="Cuántas ventas puede perder ese producto y dejar la misma plata.">Aguanta perder</th>
              <th className="px-3 py-2 text-center font-medium" title="¿Se queda en la carta o sale?">Carta</th>
            </tr>
          </thead>
          <tbody>
            {secciones.length === 0 && (
              <tr><td colSpan={10} className="px-3 py-6 text-center text-gray-500">Ningún precio cambia. Escribe uno en «Toda la carta» o vuelve a la sugerencia.</td></tr>
            )}
            {secciones.map(([titulo, fs]) => (
              <SeccionFilas key={titulo} titulo={titulo} filas={fs} insumosPct={insumosPct} salen={salen} onSalir={alternarSale} onCambiar={cambiar} onAbrir={onAbrir} />
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-500 leading-relaxed max-w-3xl">
        «Al mes» = la subida por lo que vende cada sede por semana (desde la matriz de La carta), menos lo que dejaban
        las ventas perdidas si eliges que se venda menos. El EBITDA de hoy es el promedio de los 3 últimos meses cerrados
        (el mismo de las palancas). El escenario de insumos sube el costo de cada producto y el renglón «Costos» de la
        sede en ese %. Insumos en <span className="text-red-700">rojo</span> = pasa la meta (30% cafetería, 22% Atelier,
        55% torta de Atelier porcionada).
      </p>
    </div>
  );
}

const fechaLarga = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]} ${f.slice(0, 4)}`;

/**
 * Pedido de Jahnn (17-dic-2026): «¿cuándo subir?» lo dispara un dato, no una opinión. Avisa los insumos que subieron
 * 10% o más en 90 días y qué productos de la carta los llevan. Plegado, con el resumen visible.
 */
function AlertaPorCosto({ a, d, onAbrir }: { a: AlertaCosto; d: DatosAlertaCosto; onAbrir: (ref: string) => void }) {
  const hay = a.alertas.length > 0;
  const hoy = d.hoy;
  const compras = a.alertas.filter((x) => x.fuente === "compra").length;
  const comprasViejas = !d.ultimaCompra || d.ultimaCompra < restarDias(hoy, 30);
  return (
    <details className={`rounded-2xl border px-4 py-3 ${hay ? "border-amber-200 bg-amber-50/40" : "border-gray-200/80 bg-white"}`}>
      <summary className="cursor-pointer text-sm">
        <b>Alerta por costo:</b>{" "}
        {hay ? (
          <span>
            {a.alertas.length} {a.alertas.length === 1 ? "insumo subió" : "insumos subieron"} {UMBRAL_ALZA_PCT}% o más en {VENTANA_DIAS} días
            <span className="text-gray-500"> · {a.productos} productos de la carta los llevan, {a.pasanMeta} pasan su meta · ≈ {conSigno(a.extraMes)} de costo al mes</span>
          </span>
        ) : <span className="text-gray-500">ningún insumo de la carta subió {UMBRAL_ALZA_PCT}% o más en {VENTANA_DIAS} días</span>}
      </summary>
      <div className="mt-2 space-y-3 text-xs text-gray-700 leading-relaxed">
        <p className="max-w-4xl">
          Mira dos cosas. <b>1.</b> El precio de cada insumo en <b>Recetas y costos</b> hoy contra el de hace {VENTANA_DIAS} días
          (el {fechaLarga(restarDias(hoy, VENTANA_DIAS))}) o, si es más nuevo, contra el primer precio guardado. <b>2.</b> Lo que de verdad
          se paga en <b>Control de Caja</b> contra el precio de la receta, con los mismos filtros de <b>Grupo → Insumos → Precios por
          revisar</b>: el precio típico de las últimas compras (un pico de una semana no cuenta), más de 10% en lo fresco o 5% en lo
          demás, y S/ 20 al mes o más. Para pasarlo a la receta: botón «Actualizar receta» en esa lista (solo dirección). Si un insumo sube {UMBRAL_ALZA_PCT}% o más, avisa qué productos
          lo llevan y cuánto sube su costo. Es la señal para revisar precios: primero la receta o el proveedor, después el precio
          {" "}(ver la regla de la casa). Un cambio también puede ser una corrección de un precio mal escrito: revísalo antes de decidir.
        </p>
        {hay && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Insumo</th>
                  <th className="px-2 py-1.5 text-right font-medium">Antes → hoy</th>
                  <th className="px-2 py-1.5 text-right font-medium">Alza</th>
                  <th className="px-2 py-1.5 text-left font-medium" title="En rojo: sus insumos ya pasan la meta. Entre paréntesis: cuánto le sube el costo por unidad.">Productos que lo llevan</th>
                  <th className="px-2 py-1.5 text-right font-medium" title="Con lo que se vende hoy en Fonavi + Centro (aprox.)">Costo extra al mes</th>
                </tr>
              </thead>
              <tbody>
                {a.alertas.map((x) => (
                  <tr key={`${x.fuente}|${x.origen}|${x.sku}`} className="border-t border-gray-100 align-top">
                    <td className="px-2 py-1.5">
                      {x.nombre} <span className="text-gray-400">({x.origen === "Atelier" ? "Atelier" : "cafeterías"}, por {x.unidad})</span>
                      {x.fuente === "compra" && <div className="text-[11px] text-amber-700">Compra más cara que la receta · {x.proveedor}</div>}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                      {sol2(x.antes)} → {sol2(x.ahora)}
                      <div className="text-[11px] text-gray-400">{x.fuente === "compra" ? `receta → compra del ${fechaLarga(x.desde)}` : `desde ${fechaLarga(x.desde)}`}</div>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-red-700">+{x.alzaPct.toFixed(0)}%</td>
                    <td className="px-2 py-1.5">
                      {x.productos.map((p, i) => (
                        <span key={p.ref}>
                          {i > 0 && " · "}
                          <button type="button" onClick={() => onAbrir(p.ref)} className={`hover:underline ${p.pasaMeta ? "text-red-700" : ""}`}
                            title={`Insumos ${p.insumosPct.toFixed(0)}% del precio (meta ${p.metaPct}%)`}>{p.nombre}</button>
                          <span className="text-gray-400"> (+{sol2(p.extraUnidad)})</span>
                        </span>
                      ))}
                      {x.menores > 0 && <span className="text-gray-400">{x.productos.length > 0 ? " · " : ""}{x.menores} {x.menores === 1 ? "producto más" : "productos más"} con menos de S/ 0.01</span>}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{conSigno(x.extraMes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={comprasViejas ? "text-amber-800" : "text-gray-500"}>
          Compras de Control de Caja: {d.ultimaCompra ? <>la última registrada es del <b>{fechaLarga(d.ultimaCompra)}</b></> : "todavía no hay compras registradas"}
          {" "}· {d.conectados} {d.conectados === 1 ? "insumo conectado" : "insumos conectados"} con lo que se compra
          {compras > 0 && <> · {compras} {compras === 1 ? "compra más cara" : "compras más caras"} que la receta</>}.
          {comprasViejas && " Para que la alerta vea el alza del Niño, el administrador debe registrar cada compra con su precio en Control de Caja."}
          {d.conectados < 30 && <> Conecta más insumos en <a href="/grupo/precios-compra" className="font-medium text-primary underline">Precios de compra</a>: sin conexión, la compra no se compara con la receta.</>}
        </p>
        {a.sinCarta > 0 && <p className="text-gray-500">Otros {a.sinCarta} insumos subieron {UMBRAL_ALZA_PCT}% o más pero no los lleva ningún producto de esta carta (pueden ser de Atelier o de recetas sin desglose).</p>}
      </div>
    </details>
  );
}

/**
 * La regla de la casa para subir precios (17-dic-2026, aprobada por Jahnn). Dice además si los precios del cuadro la
 * cumplen. Plegada, con el resumen visible.
 */
function ReglaDeLaCasa({ filas, hoy }: { filas: FilaNuevaCarta[]; hoy: string | null }) {
  const fallas = revisarRegla(filas);
  const motivo = { tope: `sube más de ${TOPE_REGLA_PCT}%`, receta: "se arregla con la receta, no con el precio", ancla: "es un ancla y sube antes que el resto de su sección" } as const;
  const meses = MESES_RONDA.map((m) => ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"][m - 1]);
  return (
    <details className="rounded-2xl border border-gray-200/80 bg-white px-4 py-3">
      <summary className="cursor-pointer text-sm">
        <b>Regla de la casa para subir precios</b>
        <span className={fallas.length ? "text-amber-700" : "text-emerald-700"}>
          {" "}· {fallas.length ? `${fallas.length} ${fallas.length === 1 ? "precio no la cumple" : "precios no la cumplen"}` : "tu cuadro la cumple"}
        </span>
        {hoy && <span className="text-gray-500"> · próxima ronda: domingo {fechaLarga(proximaRonda(hoy))}</span>}
      </summary>
      <div className="mt-2 space-y-2 text-xs text-gray-700 leading-relaxed max-w-4xl">
        <ol className="list-decimal pl-5 space-y-1">
          <li><b>Dos rondas al año, en fechas fijas:</b> el primer domingo de {meses.join(" y de ")} (las semanas de Byte empiezan el domingo). Fuera de esas fechas solo si la alerta por costo lo pide.</li>
          <li><b>Ningún producto sube más de {TOPE_REGLA_PCT}%</b> en una ronda.</li>
          <li><b>Las anclas suben al final:</b> lo que el cliente compara con otros locales (agua, americano, pan, jugos…) sube solo si ya sube el resto de su sección.</li>
          <li><b>Primero la receta:</b> si un producto pasa la meta por su receta («revisar receta»), se arregla la receta o el proveedor, no el precio.</li>
          <li><b>4 semanas después</b> de cada ronda se mira cuánto se vende cada producto que subió antes de decidir la siguiente.</li>
        </ol>
        {fallas.length > 0 && (
          <ul className="space-y-0.5 text-amber-800">
            {fallas.map((f) => <li key={f.ref}>{filas.find((x) => x.ref === f.ref)?.nombre}: {motivo[f.motivo]}.</li>)}
          </ul>
        )}
      </div>
    </details>
  );
}

/**
 * Pedido de Jahnn (16-dic-2026): «un botón que suba los precios por categoría un %: panes 1%, postres 3 o 5%».
 * Jahnn pone la meta de cada categoría; el sistema elige qué productos suben un paso de carta hasta que el promedio de
 * la categoría llegue a esa meta (un % parejo no cabe en precios redondos). Plegado, con el resumen visible.
 */
function SubidaPorCategoria({ base, salen, insumosPct, onAplicar }: { base: ProductoNuevaCarta[]; salen: Set<string>; insumosPct: number; onAplicar: (p: Record<string, number>) => void }) {
  const [metas, setMetas] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- arranque único: lo escrito en este navegador */
    setMetas(leerMetasCategoria());
  }, []);
  useEffect(() => {
    if (metas) try { window.localStorage.setItem(CLAVE_CATEGORIAS, JSON.stringify(metas)); } catch { /* sin espacio: solo no se recuerda */ }
  }, [metas]);
  const quedan = useMemo(() => base.filter((p) => !salen.has(p.ref)), [base, salen]);
  const cats = useMemo(() => categoriasCarta(quedan, insumosPct), [quedan, insumosPct]);
  const efectivas = useMemo(() => Object.fromEntries(cats.map((c) => [c.categoria, metas?.[c.categoria] ?? c.sugeridoPct])) as Record<string, number>, [cats, metas]);
  const plan = useMemo(() => preciosPorCategoria(quedan, efectivas), [quedan, efectivas]);
  const logrado = new Map(plan.resultado.map((r) => [r.categoria, r]));
  const suben = plan.resultado.reduce((a, r) => a + r.suben, 0);
  const resumen = cats.filter((c) => (efectivas[c.categoria] ?? 0) > 0).map((c) => `${nombreSeccion(c.categoria)} +${(efectivas[c.categoria] ?? 0).toLocaleString("es-PE")}%`);
  const cambiarMeta = (f: string, texto: string) => {
    const n = Number(texto.replace("%", "").replace(",", ".").trim());
    if (!Number.isFinite(n) || n < 0 || n > 30) return;
    setMetas((m) => ({ ...(m ?? {}), [f]: Math.round(n * 10) / 10 }));
  };
  return (
    <details className="rounded-2xl border border-gray-200/80 bg-white px-4 py-3">
      <summary className="cursor-pointer text-sm">
        <b>Subida por categoría</b>
        <span className="text-gray-500"> · {resumen.length ? resumen.join(" · ") : "ninguna categoría sube"} · {suben} productos suben</span>
      </summary>
      <div className="mt-2 space-y-3 text-xs text-gray-700 leading-relaxed">
        <p className="max-w-4xl">
          Pon cuánto quieres que suba cada categoría <b>en promedio</b>. Un % parejo no cabe en la carta (S/ 5.00 + 1% = S/ 5.05:
          o se queda en 5.00 o pasa a 5.50). Por eso el sistema elige <b>qué productos</b> suben un paso de carta hasta que el promedio
          de la categoría llegue a tu meta. Primero suben los que más pasan su meta de insumos. Las <b>anclas</b> (pan, agua,
          americano…) suben al final, solo si con el resto no se llega. Lo que se arregla con la receta, lo que se vende poco y lo que
          sale de la carta no sube. Las categorías son las secciones de la carta; los adicionales no entran.
        </p>
        <p className="max-w-4xl text-gray-500">
          <b>Sugerido</b> = lo que cubre el alza de insumos del escenario de arriba
          {insumosPct > 0 ? ` (+${insumosPct}%)` : " (ahora «Como hoy»: elige +5% o +10% para verlo)"} sin perder soles,
          más lo que falta para volver a la meta de insumos si la categoría ya la pasa. Tope {TOPE_CATEGORIA}%.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">Categoría</th>
                <th className="px-2 py-1.5 text-right font-medium" title="Lo que vende la carta al mes, Fonavi + Centro, a precio de hoy">Venta al mes</th>
                <th className="px-2 py-1.5 text-right font-medium" title="% de la venta de la carta">Peso</th>
                <th className="px-2 py-1.5 text-right font-medium" title="Insumos de lo vendido ÷ venta, hoy · meta de la categoría">Insumos · meta</th>
                <th className="px-2 py-1.5 text-right font-medium">Sugerido</th>
                <th className="px-2 py-1.5 text-right font-medium">Tu meta</th>
                <th className="px-2 py-1.5 text-right font-medium" title="La subida promedio que logra la categoría con los productos elegidos">Logra</th>
                <th className="px-2 py-1.5 text-right font-medium" title="Productos que suben · productos que pueden subir">Suben</th>
              </tr>
            </thead>
            <tbody>
              {cats.map((c) => {
                const r = logrado.get(c.categoria);
                const pasa = c.insumosPct !== null && c.metaPct !== null && c.insumosPct > c.metaPct;
                const meta = efectivas[c.categoria] ?? 0;
                return (
                  <tr key={c.categoria} className="border-t border-gray-100">
                    <td className="px-2 py-1.5">{nombreSeccion(c.categoria)} <span className="text-gray-400">({c.productos})</span></td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{soles(c.ventaMes)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{c.pesoPct.toFixed(0)}%</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {c.insumosPct === null ? <span className="text-gray-400">sin costo</span> : <><span className={pasa ? "text-red-700" : ""}>{c.insumosPct.toFixed(0)}%</span><span className="text-gray-400"> · {c.metaPct?.toFixed(0)}%</span></>}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-amber-700">+{c.sugeridoPct.toLocaleString("es-PE")}%</td>
                    <td className="px-2 py-1.5 text-right">
                      <input key={`${c.categoria}:${meta}`} defaultValue={String(meta)} inputMode="decimal" aria-label={`Meta de subida de ${c.categoria}`}
                        onBlur={(e) => cambiarMeta(c.categoria, e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                        className="w-14 rounded-md border border-gray-200 px-1.5 py-0.5 text-right tabular-nums" />
                      <span className="ml-0.5 text-gray-500">%</span>
                    </td>
                    <td className={`px-2 py-1.5 text-right tabular-nums ${r && meta > 0 && r.logradoPct + 0.5 < meta ? "text-amber-700" : ""}`}>
                      {r && r.suben > 0 ? `+${r.logradoPct.toFixed(1)}%` : "—"}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-gray-600">{r?.suben ?? 0} de {c.elegibles}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-gray-500">«Logra» en ámbar = con los productos que pueden subir no se llega a tu meta.</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => onAplicar(plan.precios)} className="rounded-lg bg-[#004C40] px-3 py-1.5 text-xs font-medium text-white">
            Usar estos precios en el cuadro ({suben} suben)
          </button>
          <button type="button" onClick={() => setMetas({})} className="font-medium text-primary">Volver a lo sugerido</button>
        </div>
        <p className="text-gray-500">Reemplaza los precios del cuadro de abajo. Solo simula: la carta no cambia.</p>
      </div>
    </details>
  );
}

function TarjetaSede({ s, insumosPct }: { s: ResumenNuevaCarta; insumosPct: number }) {
  const llega = s.metaPct !== null && s.ebitdaNuevo >= s.metaPct;
  const cubre = s.subidaPromedioPct >= s.subidaParaCubrirPct;
  const neto = s.extraMes - (insumosPct > 0 ? s.costoEscenarioMes : 0);
  return (
    <div className="rounded-2xl border border-gray-200/80 bg-white px-4 py-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-gray-900">{s.sede}</h3>
        <span className="text-xs text-gray-500">{s.cambian} productos cambian</span>
      </div>
      {/* Pedido de Jahnn (16-dic-2026): la cifra grande no se movía con el escenario de insumos y parecía que se ganaba
          lo mismo. Ahora es el resultado NETO contra hoy: lo que deja la subida menos lo que quita el alza de insumos. */}
      <div className="mt-2 flex items-baseline gap-2">
        <span className={`text-2xl font-semibold tabular-nums ${neto >= 0 ? "text-emerald-700" : "text-red-700"}`}>{conSigno(neto)}</span>
        <span className="text-xs text-gray-500">{insumosPct > 0 ? "al mes contra hoy" : "al mes por la nueva carta"}</span>
      </div>
      {insumosPct > 0 && (
        <p className="mt-0.5 text-xs text-gray-500 tabular-nums">
          La subida de precios deja <span className="text-emerald-700">{conSigno(s.extraMes)}</span>; el alza de insumos de +{insumosPct}% quita <span className="text-red-700">−{soles(s.costoEscenarioMes)}</span>.
        </p>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-gray-500">EBITDA hoy</dt><dd className="text-right tabular-nums">{s.ebitdaHoy.toFixed(1)}%</dd>
        {insumosPct > 0 && (<><dt className="text-gray-500">Con insumos +{insumosPct}%, sin subir</dt><dd className="text-right tabular-nums text-red-700">{s.ebitdaSinSubir.toFixed(1)}%</dd></>)}
        <dt className="text-gray-500">Con la nueva carta</dt>
        <dd className="text-right tabular-nums font-semibold">{s.ebitdaNuevo.toFixed(1)}% <span className="text-xs font-normal text-gray-500">({pts(s.ebitdaNuevo - s.ebitdaHoy)} pts)</span></dd>
        {s.metaPct !== null && (<><dt className="text-gray-500">Meta {mesTexto(s.metaMes)}</dt><dd className={`text-right tabular-nums ${llega ? "text-emerald-700" : "text-gray-700"}`}>{s.metaPct.toFixed(1)}%{!llega && <span className="text-xs text-gray-500"> · faltan {(s.metaPct - s.ebitdaNuevo).toFixed(1)} pts</span>}</dd></>)}
        <dt className="text-gray-500">Subida promedio al cliente</dt><dd className="text-right tabular-nums">{s.subidaPromedioPct.toFixed(1)}%</dd>
        {s.fcVendidoHoy !== null && s.fcVendidoNuevo !== null && (<><dt className="text-gray-500">Insumos de lo vendido</dt><dd className="text-right tabular-nums">{s.fcVendidoHoy.toFixed(1)}% → {s.fcVendidoNuevo.toFixed(1)}%</dd></>)}
      </dl>
      {insumosPct > 0 && (
        <p className={`mt-3 rounded-lg px-3 py-2 text-xs ${cubre ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
          Con insumos +{insumosPct}% la sede pierde {soles(s.costoEscenarioMes)} al mes. Para no perder margen, la carta debería subir
          en promedio {s.subidaParaCubrirPct.toFixed(1)}%. Esta sube {s.subidaPromedioPct.toFixed(1)}%: {cubre ? "alcanza." : "no alcanza."}
        </p>
      )}
    </div>
  );
}

type PropsFilas = { insumosPct: number; salen: Set<string>; onSalir: (ref: string) => void; onCambiar: (ref: string, t: string, hoy: number) => void; onAbrir: (ref: string) => void };

function SeccionFilas({ titulo, filas, ...props }: { titulo: string; filas: FilaNuevaCarta[] } & PropsFilas) {
  return (
    <>
      <tr className="border-t border-gray-100 bg-emerald-50/40"><td colSpan={10} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-[#004C40]">{titulo}</td></tr>
      {filas.map((f) => <Fila key={`${f.ref}:${f.nuevo}`} f={f} {...props} />)}
    </>
  );
}

function Fila({ f, insumosPct, salen, onSalir, onCambiar, onAbrir }: { f: FilaNuevaCarta } & PropsFilas) {
  // La fila se monta de nuevo si el precio cambia desde afuera («Volver a la sugerencia»): key con el precio.
  const [texto, setTexto] = useState(precioCarta(f.nuevo));
  const pasa = (pct: number | null) => pct !== null && pct > f.metaPct + 1e-9;
  const nivel = nivelDe(f);
  const sale = salen.has(f.ref);
  const sugerencia = sugerenciaSalida(f);
  const cuenta = f.costo === null ? undefined
    : `Hoy: insumos S/ ${f.costo.toFixed(2)} de S/ ${precioCarta(f.precio)} = ${f.fcHoy?.toFixed(0)}%.\n`
      + `Nuevo: insumos S/ ${(f.costo * (1 + insumosPct / 100)).toFixed(2)}${insumosPct > 0 ? ` (+${insumosPct}%)` : ""} de S/ ${precioCarta(f.nuevo)} = ${f.fcNuevo?.toFixed(0)}%.`;
  return (
    <tr className={`border-t border-gray-100 ${sale ? "bg-red-50/40 text-gray-400" : f.cambia ? "" : "text-gray-500"}`}>
      <td className="px-3 py-1.5">
        <button type="button" onClick={() => onAbrir(f.ref)} className={`text-left hover:text-[#004C40] hover:underline ${sale ? "line-through" : ""}`}>{f.nombre}</button>
        {sugerencia && <span className={`ml-1.5 text-[11px] ${sugerencia === "sale" ? "text-red-700" : "text-amber-700"}`} title={TEXTO_SALIDA[sugerencia].largo}>{TEXTO_SALIDA[sugerencia].corto}</span>}
        {f.sugerido !== null && <span className="ml-1.5 text-[11px] text-amber-700" title="La carta sugiere este precio para esta ronda.">sugerido {precioCarta(f.sugerido)}</span>}
        {nivel === "ancla" && <span className="ml-1.5 text-[11px] text-gray-400" title={TEXTO_NIVEL.ancla}>ancla</span>}
        {nivel === "receta" && <span className="ml-1.5 text-[11px] text-gray-400" title={TEXTO_NIVEL.receta}>revisar receta</span>}
      </td>
      <td className="px-2 py-1.5 text-right tabular-nums">{precioCarta(f.precio)}</td>
      <td className="px-2 py-1.5 text-right">
        <input value={texto} inputMode="decimal" aria-label={`Precio nuevo de ${f.nombre}`} disabled={sale} title={sale ? "Sale de la carta: su precio no cuenta." : undefined}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => { if (leerPrecio(texto) === null) setTexto(precioCarta(f.nuevo)); else onCambiar(f.ref, texto, f.precio); }}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          className={`w-16 rounded-md border px-1.5 py-0.5 text-right tabular-nums ${f.cambia ? "border-[#098B5F] bg-emerald-50/50 font-semibold text-gray-900" : "border-gray-200"}`} />
        {f.cambia && <div className="text-[11px] text-gray-500 tabular-nums">{f.subidaPct > 0 ? "+" : ""}{f.subidaPct.toFixed(1)}%</div>}
      </td>
      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap cursor-help" title={cuenta}>
        {f.fcHoy === null ? <span className="text-gray-400">sin costo</span> : (
          <>
            <span className={pasa(f.fcHoy) ? "text-red-700" : ""}>{f.fcHoy.toFixed(0)}%</span>
            {f.fcNuevo !== null && f.fcNuevo !== f.fcHoy && <> → <span className={pasa(f.fcNuevo) ? "text-red-700 font-medium" : "font-medium"}>{f.fcNuevo.toFixed(0)}%</span></>}
          </>
        )}
      </td>
      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
        {f.margenHoy === null || f.fcHoy === null ? <span className="text-gray-400">—</span> : (
          <>
            <div>
              {sol2(f.margenHoy)}
              {f.margenNuevo !== null && Math.abs(f.margenNuevo - f.margenHoy) > 0.004 && <> → <span className={`font-medium ${f.margenNuevo < f.margenHoy ? "text-red-700" : "text-emerald-700"}`}>{sol2(f.margenNuevo)}</span></>}
            </div>
            <div className="text-[11px] text-gray-500">
              {(100 - f.fcHoy).toFixed(0)}%{f.fcNuevo !== null && f.fcNuevo !== f.fcHoy && <> → {(100 - f.fcNuevo).toFixed(0)}%</>}
            </div>
          </>
        )}
      </td>
      <td className="px-2 py-1.5 text-right tabular-nums text-gray-600 whitespace-nowrap">{un(f.unidades[2] ?? 0)} · {un(f.unidades[3] ?? 0)}</td>
      <td className="px-2 py-1.5 text-right tabular-nums">{f.cambia ? conSigno(f.extraMes[2] ?? 0) : "—"}</td>
      <td className="px-2 py-1.5 text-right tabular-nums">{f.cambia ? conSigno(f.extraMes[3] ?? 0) : "—"}</td>
      <td className="px-2 py-1.5 text-right tabular-nums text-gray-600">{f.quiebrePct !== null ? `${f.quiebrePct.toFixed(0)}%` : "—"}</td>
      <td className="px-3 py-1.5 text-center">
        <button type="button" onClick={() => onSalir(f.ref)} aria-label={`${sale ? "Dejar en la carta" : "Sacar de la carta"}: ${f.nombre}`}
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${sale ? "bg-red-100 text-red-800" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}>
          {sale ? "Sale" : "Queda"}
        </button>
      </td>
    </tr>
  );
}

