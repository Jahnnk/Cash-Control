import { CotizadorGrupo } from "@/components/cotizador/grupo-vista";

/** Grupo → Cotizador: el de las cafeterías (grupos) y el de Atelier (clientes B2B). `?ver=atelier&id=…` abre una directo. */
export default async function CotizadorGrupoPage({ searchParams }: { searchParams: Promise<{ ver?: string; id?: string }> }) {
  const { ver, id } = await searchParams;
  return <CotizadorGrupo key={`${ver ?? ""}-${id ?? ""}`} inicial={ver === "atelier" ? "atelier" : "cafeterias"} abrirId={typeof id === "string" ? id : null} />;
}
