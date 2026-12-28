"use client";

/**
 * Cotizador de grupos (27-dic-2026). La misma pantalla en Grupo (las dos sedes) y en Fonavi y Centro (solo la suya). Lo
 * que cada persona puede ver o hacer lo decide el servidor (actions/cotizador.ts).
 */

import { useCallback, useEffect, useState } from "react";
import { getCotizacion, listarCotizador } from "@/app/actions/cotizador";
import type { VistaCotizacion } from "@/lib/cotizador/vista";
import { fechaCorta, soles } from "@/lib/cotizador/mensaje";
import { puedeEliminar } from "@/lib/cotizador/reglas";
import { useToast } from "@/components/toast-provider";
import { ListaCotizaciones } from "./lista";
import { FormularioCotizacion } from "./formulario";
import { DetalleCotizacion } from "./detalle";
import { ConfiguracionCotizador } from "./configuracion";

type Pantalla = { que: "lista" } | { que: "config" } | { que: "form"; origen: VistaCotizacion | null; duplicar: boolean } | { que: "detalle"; c: VistaCotizacion };

export function CotizadorVista({ sede, abrirId = null }: { sede: "fonavi" | "centro" | null; /** Abre directo esta cotización (viene del aviso del Inicio). */ abrirId?: string | null }) {
  const { showToast } = useToast();
  const [pantalla, setPantalla] = useState<Pantalla>({ que: "lista" });
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof listarCotizador>> | null>(null);
  const [abriendo, setAbriendo] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setDatos(await listarCotizador(sede).catch(() => ({ ok: false as const, error: "No pude leer las cotizaciones. Revisa tu internet." })));
  }, [sede]);
  useEffect(() => {
    let vivo = true;
    void listarCotizador(sede).catch(() => ({ ok: false as const, error: "No pude leer las cotizaciones. Revisa tu internet." })).then((d) => { if (vivo) setDatos(d); });
    return () => { vivo = false; };
  }, [sede]);

  useEffect(() => {
    if (!abrirId) return;
    let vivo = true;
    void getCotizacion(abrirId).then((r) => { if (vivo && r.ok) setPantalla({ que: "detalle", c: r.cotizacion }); }).catch(() => {});
    return () => { vivo = false; };
  }, [abrirId]);

  const ir = (p: Pantalla) => { setPantalla(p); window.scrollTo({ top: 0 }); };
  const volver = () => { ir({ que: "lista" }); void cargar(); };
  async function abrir(id: string) {
    setAbriendo(id);
    const r = await getCotizacion(id).catch(() => ({ ok: false as const, error: "No pude abrirla. Revisa tu internet." }));
    setAbriendo(null);
    if (r.ok) ir({ que: "detalle", c: r.cotizacion }); else showToast(r.error, "error");
  }

  if (pantalla.que === "form") {
    return <FormularioCotizacion sede={sede} origen={pantalla.origen} duplicar={pantalla.duplicar} onListo={(c) => ir({ que: "detalle", c })} onVolver={volver} />;
  }
  if (pantalla.que === "detalle") {
    const c = pantalla.c;
    return <DetalleCotizacion key={`${c.id}-${c.version}`} cotizacion={c} decide={datos?.ok ? datos.decide : false} eliminable={datos?.ok ? puedeEliminar(c, datos) : false} onCambio={(n) => setPantalla({ que: "detalle", c: n })}
      onEditar={() => ir({ que: "form", origen: c, duplicar: false })} onDuplicar={() => ir({ que: "form", origen: c, duplicar: true })} onVolver={volver} />;
  }
  if (pantalla.que === "config") return <ConfiguracionCotizador onVolver={volver} />;

  return (
    <ListaCotizaciones titulo="Cotizador de grupos" ayuda="Arma el combo, obtén el precio por persona y envía la cotización."
      filas={datos?.ok ? datos.filas.map((f) => ({
        id: f.id, cliente: f.cliente, estado: f.estado,
        linea: `${f.numero}${sede ? "" : ` · ${f.sede}`} · ${fechaCorta(f.fechaEvento)} · ${f.personas} personas${f.noAprobada ? " · precio no aprobado" : ""}${f.colaborador ? ` · colaborador: ${f.colaborador}` : ""}`,
        colaborador: !!f.colaborador,
        monto: soles(f.total), submonto: `${soles(f.precio)} c/u`,
      })) : null}
      error={datos && !datos.ok ? datos.error : null} abriendo={abriendo} onAbrir={(id) => void abrir(id)}
      onNueva={() => ir({ que: "form", origen: null, duplicar: false })} onConfig={datos?.ok && datos.decide ? () => ir({ que: "config" }) : undefined} />
  );
}
