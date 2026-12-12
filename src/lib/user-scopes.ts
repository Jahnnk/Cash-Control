/** Roles asignables a usuarios del personal (tabla app_users).
 * Desde el 21-nov-2026 (puerta única, decisión de Jahnn) la dirección también tiene cuenta personal: «direccion-jahnn»
 * da el mismo acceso total que la llave maestra. La llave maestra (APP_PASSWORD) sigue en Vercel solo para emergencias.
 * «finanzas» (22-nov-2026): la gerencia de finanzas (hoy Kelly, mañana otra persona) ve todo MENOS Configuración y el
 * Sistema de Dirección. «direccion-kelly» ya no se ofrece (Jahnn no quiere que la gerencia tenga su mismo poder). */

export const USER_SCOPES = [
  "direccion-jahnn",
  "finanzas",
  "admin-atelier",
  "admin-fonavi",
  "admin-centro",
  "verif-fonavi",
  "verif-centro",
  // Dirección compartida del Highlight y las supervisiones: asigna el
  // Highlight de las tres sedes y registra las visitas de supervisión,
  // sin ver nada financiero. Es de Juani (socia), que supervisa los
  // locales una o dos veces por semana.
  "highlight",
  // Asistentes externos (bots; 18-oct-2026): MIRAN el Dashboard de Grupo y Reportes, sin guardar, subir ni
  // borrar nada ahí. Desde el 12-dic-2026 también gestionan Acuerdos y tareas (igual que «equipo»: ven, crean,
  // asignan y comentan; no aprueban) y miran las metas (Objetivos mensuales). Se apaga con un clic.
  "lector",
  // Acuerdos y tareas (19-nov-2026): coordinadora de marketing, socias. Ve todos los acuerdos, crea y
  // asigna tareas; sin acceso financiero.
  "equipo",
] as const;

export type UserScope = (typeof USER_SCOPES)[number];

export function isUserScope(v: string): v is UserScope {
  return (USER_SCOPES as readonly string[]).includes(v);
}

/** Etiquetas en español para la pantalla de usuarios. */
export const SCOPE_LABELS: Record<UserScope, string> = {
  "direccion-jahnn": "Dirección · Jahnn (acceso total)",
  finanzas: "Gerencia de finanzas · todo menos Configuración y Sistema de Dirección",
  "admin-atelier": "Administración · Panel de Atelier",
  "admin-fonavi": "Administración · Panel de Fonavi",
  "admin-centro": "Administración · Panel de Centro",
  "verif-fonavi": "Verificador de conteo · Fonavi",
  "verif-centro": "Verificador de conteo · Centro",
  highlight: "Highlight y supervisiones · 3 sedes (sin acceso financiero)",
  equipo: "Acuerdos y tareas · ve, crea y asigna (sin acceso financiero)",
  lector: "Asistente (bot) · mira Dashboard, Reportes y Metas; gestiona Acuerdos y tareas",
};

/** Cuenta personal de la dirección → quién es (mismo acceso que la llave maestra). null = no es de dirección.
 * «direccion-kelly» queda solo por compatibilidad: ya no se puede asignar. */
export function quienDireccion(scope: string): "jahnn" | "kelly" | null {
  return scope === "direccion-jahnn" ? "jahnn" : scope === "direccion-kelly" ? "kelly" : null;
}

/** Correo válido y normalizado (minúsculas, sin espacios). null = vacío o mal escrito. */
export function normalizarEmail(v: string | null | undefined): string | null {
  const e = (v ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120 ? e : null;
}

/** Rutas que la gerencia de finanzas NO puede abrir: Configuración (cuentas y contraseñas, de cualquier sede) y el
 * Sistema de Dirección. Decisión de Jahnn, 22-nov-2026. */
export function rutaBloqueadaParaFinanzas(pathname: string): boolean {
  if (pathname === "/grupo/direccion" || pathname.startsWith("/grupo/direccion/")) return true;
  return /^\/[^/]+\/configuracion(\/|$)/.test(pathname);
}
