"use client";

/** Cotizador B2B de Atelier (28-dic-2026): pedidos con total y listas de precios. La misma pantalla en Atelier y en Grupo. */

import { useCallback, useEffect, useState } from "react";
import { getCotizacionB2B, listarCotizacionesB2B } from "@/app/actions/cotizador-b2b";
import type { VistaB2B } from "@/lib/cotizador/b2b";
import { fechaCorta, soles } from "@/lib/cotizador/mensaje";
import { puedeEliminar } from "@/lib/cotizador/reglas";
import { useToast } from "@/components/toast-provider";
import { ListaCotizaciones } from "./lista";
import { FormularioB2B } from "./b2b-formulario";
import { DetalleB2B } from "./b2b-detalle";
import { ConfiguracionCotizador } from "./configuracion";

type Pantalla = { que: "lista" } | { que: "config" } | { que: "form"; origen: VistaB2B | null; duplicar: boolean } | { que: "detalle"; c: VistaB2B };
const leer = () => listarCotizacionesB2B().catch(() => ({ ok: false as const, error: "No pude leer las cotizaciones. Revisa tu internet." }));

export function CotizadorB2B({ abrirId = null }: { /** Abre directo esta cotización (viene del aviso del Inicio). */ abrirId?: string | null }) {
  const { showToast } = useToast();
  const [pantalla, setPantalla] = useState<Pantalla>({ que: "lista" });
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof leer>> | null>(null);
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const cargar = useCallback(async () => { setDatos(await leer()); }, []);
  useEffect(() => {
    let vivo = true;
    void leer().then((d) => { if (vivo) setDatos(d); });
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    if (!abrirId) return;
    let vivo = true;
    void getCotizacionB2B(abrirId).then((r) => { if (vivo && r.ok) setPantalla({ que: "detalle", c: r.cotizacion }); }).catch(() => {});
    return () => { vivo = false; };
  }, [abrirId]);

  const ir = (p: Pantalla) => { setPantalla(p); window.scrollTo({ top: 0 }); };
  const volver = () => { ir({ que: "lista" }); void cargar(); };
  async function abrir(id: string) {
    setAbriendo(id);
    const r = await getCotizacionB2B(id).catch(() => ({ ok: false as const, error: "No pude abrirla. Revisa tu internet." }));
    setAbriendo(null);
    if (r.ok) ir({ que: "detalle", c: r.cotizacion }); else showToast(r.error, "error");
  }

  if (pantalla.que === "form") return <FormularioB2B origen={pantalla.origen} duplicar={pantalla.duplicar} onListo={(c) => ir({ que: "detalle", c })} onVolver={volver} />;
  if (pantalla.que === "detalle") {
    const c = pantalla.c;
    return <DetalleB2B key={`${c.id}-${c.version}`} cotizacion={c} decide={datos?.ok ? datos.decide : false} eliminable={datos?.ok ? puedeEliminar(c, datos) : false} onCambio={(n) => setPantalla({ que: "detalle", c: n })}
      onEditar={() => ir({ que: "form", origen: c, duplicar: false })} onDuplicar={() => ir({ que: "form", origen: c, duplicar: true })} onVolver={volver} />;
  }
  if (pantalla.que === "config") return <ConfiguracionCotizador onVolver={volver} />;
  return (
    <ListaCotizaciones titulo="Cotizador B2B de Atelier" ayuda="Cotiza un pedido o arma una lista de precios para un cliente."
      filas={datos?.ok ? datos.filas.map((f) => ({
        id: f.id, cliente: f.cliente, estado: f.estado,
        linea: `${f.numero} · ${f.entrega ? `entrega ${fechaCorta(f.entrega)}` : "lista de precios"}${f.noAprobada ? " · precio no aprobado" : ""}`,
        monto: f.total === null ? "Lista" : soles(f.total), submonto: `${f.productos} ${f.productos === 1 ? "producto" : "productos"}`,
      })) : null}
      error={datos && !datos.ok ? datos.error : null} abriendo={abriendo} onAbrir={(id) => void abrir(id)}
      onNueva={() => ir({ que: "form", origen: null, duplicar: false })} onConfig={datos?.ok && datos.decide ? () => ir({ que: "config" }) : undefined} />
  );
}
