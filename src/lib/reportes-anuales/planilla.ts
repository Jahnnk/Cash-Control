/**
 * Reportes anuales · hoja 8 (planilla). Puro.
 * Las filas salen SIN nombre ni DNI: el DNI solo se usa aquí para dar el mismo código a la misma persona.
 */

export type Trabajador = { id: string; dni: string | null; businessId: number; cargo: string | null; jornada: string | null; horasSemanales: number | null; creado: string };
export type HorasMes = { dni: string; businessId: number; mes: string; horas: number | null };
export type FilaPlanilla = { mes: string; codigo: string; businessId: number; cargo: string | null; jornada: string | null; horasSemanales: number | null; horasMes: number | null };

const persona = (t: Pick<Trabajador, "id" | "dni">) => t.dni?.trim() || t.id;

/**
 * T01, T02… por orden de ingreso al sistema. Se arma SIEMPRE con todos los trabajadores (también los que ya salieron y
 * sin importar el filtro), así el código no cambia de un mes a otro ni entre sedes.
 */
export function codigosDe(todos: Trabajador[]): Map<string, string> {
  const orden = [...todos].sort((a, b) => a.creado.localeCompare(b.creado) || a.id.localeCompare(b.id));
  const out = new Map<string, string>();
  for (const t of orden) if (!out.has(persona(t))) out.set(persona(t), `T${String(out.size + 1).padStart(2, "0")}`);
  return out;
}

export function filasPlanilla(todos: Trabajador[], horas: HorasMes[], sedes: number[], meses: string[]): FilaPlanilla[] {
  const codigos = codigosDe(todos);
  return horas.filter((h) => sedes.includes(h.businessId) && meses.includes(h.mes)).flatMap((h) => {
    const t = todos.find((x) => x.businessId === h.businessId && x.dni?.trim() === h.dni.trim());
    return t ? [{ mes: h.mes, codigo: codigos.get(persona(t))!, businessId: h.businessId, cargo: t.cargo, jornada: t.jornada, horasSemanales: t.horasSemanales, horasMes: h.horas }] : [];
  }).sort((a, b) => a.mes.localeCompare(b.mes) || a.businessId - b.businessId || a.codigo.localeCompare(b.codigo));
}
