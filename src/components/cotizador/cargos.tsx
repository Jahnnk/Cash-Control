"use client";

/** Packaging, delivery y servicio: se marcan solo si hacen falta. Iguales en los dos cotizadores. */

import { montoValido, NOMBRE_CARGO, TIPOS_CARGO, type Cargo, type LineaCargo, type TipoCargo } from "@/lib/cotizador/cargos";
import { soles } from "@/lib/cotizador/mensaje";
import { CAMPO, Tarjeta } from "./piezas";

/** Lo que se escribe; sin la llave = no se cobra. */
export type CargosEscritos = Partial<Record<TipoCargo, { monto: string; porPersona: boolean }>>;
const num = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : NaN);

export const escribirCargos = (cargos: Cargo[] | undefined): CargosEscritos => Object.fromEntries((cargos ?? []).map((c) => [c.tipo, { monto: String(c.monto), porPersona: c.porPersona }]));
/** Los que ya tienen un monto válido. */
export const cargosListos = (x: CargosEscritos): Cargo[] => TIPOS_CARGO.flatMap((tipo) => { const c = x[tipo]; return c && montoValido(num(c.monto)) ? [{ tipo, monto: num(c.monto), porPersona: c.porPersona }] : []; });
/** «Falta el monto de delivery.», o null. */
export function faltaCargo(x: CargosEscritos): string | null {
  const t = TIPOS_CARGO.find((k) => x[k] && !montoValido(num(x[k]!.monto)));
  return t ? `Falta el monto de ${NOMBRE_CARGO[t].toLowerCase()}.` : null;
}

export function CamposCargos({ valor, onChange, conPersonas }: { valor: CargosEscritos; onChange: (x: CargosEscritos) => void; conPersonas: boolean }) {
  const poner = (t: TipoCargo, x: CargosEscritos[TipoCargo]) => onChange({ ...valor, [t]: x });
  return (
    <Tarjeta titulo="Packaging, delivery y servicio">
      <p className="-mt-2 mb-2 text-xs text-gray-500">Marca solo lo que se cobra aparte. Se suma al total y el cliente lo ve en su propia línea.</p>
      <div className="divide-y divide-gray-100">
        {TIPOS_CARGO.map((t) => {
          const c = valor[t];
          return (
            <div key={t} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
              <label className="flex min-h-10 min-w-32 flex-1 cursor-pointer items-center gap-2.5 text-sm font-medium text-gray-900">
                <input type="checkbox" checked={!!c} onChange={(e) => poner(t, e.target.checked ? { monto: "", porPersona: conPersonas && t === "packaging" } : undefined)} className="h-4 w-4 accent-primary" />{NOMBRE_CARGO[t]}
              </label>
              {c && (
                <div className="flex w-full gap-2 sm:w-auto">
                  <input inputMode="decimal" value={c.monto} placeholder="S/" aria-label={`Monto de ${NOMBRE_CARGO[t].toLowerCase()} en soles`} onChange={(e) => poner(t, { ...c, monto: e.target.value })} className={`${CAMPO} sm:w-28`} />
                  {conPersonas && (
                    <select value={c.porPersona ? "persona" : "total"} aria-label={`Cómo se cobra ${NOMBRE_CARGO[t].toLowerCase()}`} onChange={(e) => poner(t, { ...c, porPersona: e.target.value === "persona" })} className={`${CAMPO} sm:w-36`}>
                      <option value="total">en total</option><option value="persona">por persona</option>
                    </select>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Tarjeta>
  );
}

export const LineasCargos = ({ lineas }: { lineas: LineaCargo[] }) => lineas.map((l) => (
  <div key={l.nombre} className="flex items-baseline justify-between gap-3 py-2 text-sm">
    <span className="text-gray-900">{l.nombre}{l.cantidad !== null && <span className="block text-xs text-gray-500">{l.cantidad} × {soles(l.unitario)}</span>}</span>
    <b className="shrink-0 tabular-nums text-gray-900">{soles(l.subtotal)}</b>
  </div>
));

export const NotaMargen = () => <p className="mt-2 text-xs text-gray-600">Packaging, delivery y servicio no entran en este margen.</p>;
