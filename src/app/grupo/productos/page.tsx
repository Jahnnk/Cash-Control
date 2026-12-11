import { redirect } from "next/navigation";

// Productos se unió a La carta (11-dic-2026): el buscador arriba, las ventas en cada carta y
// «Ventas y datos» (subir rotación de Byte, comparativo, cruce Atelier). Los enlaces viejos llegan ahí.
export default function GrupoProductosPage() {
  redirect("/grupo/carta?vista=datos");
}
