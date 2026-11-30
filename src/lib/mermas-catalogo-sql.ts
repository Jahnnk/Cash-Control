/**
 * La lista de costos que ve el administrador al anotar mermas (Panel de Sede → Detalle de mermas).
 *
 * Pedido de Jahnn (30-nov-2026): «Insumos y packaging + Recetas y costos son la base de todo; de aquí se alimenta
 * todo». Mermas usa la MISMA lista que esas pantallas, con los precios y recetas de hoy:
 *   · Atelier: sus insumos, recetas y sub-recetas (leerCatalogo).
 *   · Fonavi y Centro: los insumos de cafetería, sus recetas y sub-recetas, y lo que manda Atelier a precio interno
 *     (leerCatalogoCafeteria). Antes no tenían lista con costo: anotaban a mano, casi siempre a precio de venta.
 * No ofrece lo archivado (sigue costeando lo viejo, pero no se elige) ni lo que no tiene costo.
 */

import type { NeonQueryFunction } from "@neondatabase/serverless";
import type { CostoPreparacion } from "@/lib/costos-preparaciones";
import { leerCatalogo } from "@/lib/catalogo-costos-sql";
import { leerCatalogoCafeteria } from "@/lib/carta-sql";
import { CAFETERIAS } from "@/lib/recetas-cafeteria";

type Sql = NeonQueryFunction<false, false>;

export async function catalogoParaMermas(sql: Sql, bId: number): Promise<CostoPreparacion[]> {
  const cafeteria = bId !== 1;
  const [lista, recetasArchivadas] = await Promise.all([
    cafeteria
      ? leerCatalogoCafeteria(sql).then((c) => ({ efectivo: c.efectivo, archivados: c.archivados }))
      : leerCatalogo(sql, 1).then((c) => ({ efectivo: c.efectivo, archivados: c.archivados })),
    (sql`SELECT ref FROM recetas_archivadas WHERE business_id = ${cafeteria ? CAFETERIAS : 1}` as unknown as Promise<{ ref: string }[]>).catch(() => []),
  ]);
  const fuera = new Set([...lista.archivados, ...recetasArchivadas.map((r) => r.ref)]);
  return lista.efectivo.filter((i) => !fuera.has(i.ref) && i.costo !== null && Number.isFinite(i.costo));
}
