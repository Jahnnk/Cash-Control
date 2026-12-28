import { notFound } from "next/navigation";
import { CotizadorVista } from "@/components/cotizador/cotizador-vista";

/** Fonavi y Centro → Cotizador de grupos. Atelier no atiende grupos. */
export default async function CotizadorSedePage({ params }: { params: Promise<{ negocio: string }> }) {
  const { negocio } = await params;
  if (negocio !== "fonavi" && negocio !== "centro") notFound();
  return <CotizadorVista sede={negocio} />;
}
