import { notFound } from "next/navigation";
import { CotizadorB2B } from "@/components/cotizador/b2b-vista";
import { CotizadorVista } from "@/components/cotizador/cotizador-vista";

/** Fonavi y Centro cotizan combos para grupos; Atelier, pedidos y listas de precios para clientes B2B. */
export default async function CotizadorSedePage({ params }: { params: Promise<{ negocio: string }> }) {
  const { negocio } = await params;
  if (negocio === "atelier") return <CotizadorB2B />;
  if (negocio !== "fonavi" && negocio !== "centro") notFound();
  return <CotizadorVista sede={negocio} />;
}
