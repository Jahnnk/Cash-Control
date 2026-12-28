import { NextResponse, type NextRequest } from "next/server";
import { neon } from "@neondatabase/serverless";
import { verifyAuthToken, verifyScopedToken, parseUserTokenId, verifyUserToken } from "@/lib/auth-token";
import { rutaBloqueadaParaFinanzas } from "@/lib/user-scopes";

const VALID_SCOPES = ["atelier", "fonavi", "centro", "grupo"] as const;
type Scope = typeof VALID_SCOPES[number];
type Role = "admin" | "kelly";

const BUSINESS_COOKIE = "yayis_business";
const BUSINESS_HEADER = "x-active-business";
const ROLE_COOKIE = "yayis_role";
const AUTH_COOKIE = "yayis_auth";

/**
 * Rutas que NO requieren sesión (contraseña). Solo el login: todo lo
 * demás —incluido el selector de rol— queda detrás de la contraseña.
 */
const AUTH_PUBLIC_PATHS = ["/login"];

/** Rutas públicas que NO requieren rol seleccionado (pero sí sesión). */
const PUBLIC_PATHS = ["/", "/select-business", "/acceso-denegado", "/inicio"];

/**
 * Endpoints API públicos que NO requieren cookie de rol. Su propia
 * autenticación va en cada route handler (ej. /api/keep-alive valida
 * KEEP_ALIVE_TOKEN). Sin esta excepción el middleware redirige a /
 * y los cron jobs externos no llegan al handler.
 */
const PUBLIC_API_PREFIXES = ["/api/keep-alive", "/api/recetas-panadero"];

/**
 * Páginas públicas sin sesión: el vale de consumo que ve el invitado de
 * «Primer cliente» (/vale/7K3Q-M2PA) y el canje suelto en caja (/vale). Los
 * cajeros y los invitados no tienen cuenta. La página solo muestra sede,
 * productos, vigencia y estado; lo único que escribe es el canje en caja,
 * que exige el PIN de 6 dígitos de la sede con bloqueo por intentos
 * (actions/vales-caja.ts). El canje del encargado sigue exigiendo su login.
 */
const PUBLIC_PAGE_PREFIXES = ["/vale/"];

/**
 * Rutas de API que un usuario CON ALCANCE (admin de sede, verificador,
 * dirección del Highlight) sí puede tocar, aunque estén fuera de su
 * prefijo de pantalla.
 *
 * Sin esta lista el middleware los redirigía a su panel: el navegador
 * recibía el HTML del panel en vez de una respuesta, `res.json()`
 * reventaba y el usuario veía "revisa tu conexión". Ese fue el motivo
 * real de que NINGÚN administrador pudiera subir una foto del Highlight
 * (13-ago-2026) — el permiso nunca fue el problema, la petición ni
 * siquiera llegaba.
 *
 * Cada una revalida permisos por su cuenta y no se confía en esta lista
 * como control de acceso:
 *   · /api/highlight-photos  → puedeSobreHighlight(sede del Highlight)
 *   · /api/supervision-photos → sesionPuede(sede de la observación)
 *   · /api/attachments/[id]  → por rol si es foto de Highlight o de
 *                              supervisión; por
 *                              negocio activo si es constancia de pago
 *                              (y la sede activa la inyecta este mismo
 *                              middleware, así que queda acotado).
 *   · /api/cotizaciones/[id] → accesoCotizador + sede de la cotización
 *                              (Word y PDF; nunca llevan costos).
 *   · /api/cotizaciones/b2b/[id] → accesoB2B (dirección y admin de Atelier).
 */
const API_CON_ALCANCE = ["/api/highlight-photos", "/api/supervision-photos", "/api/attachments", "/api/cotizaciones"];

function esApiConAlcance(pathname: string): boolean {
  return API_CON_ALCANCE.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** Scopes permitidos por rol. */
function allowedScopesForRole(role: Role): Scope[] {
  // Desde jul-2026 Kelly también lleva Atelier — ambos roles ven todo.
  void role;
  return ["atelier", "fonavi", "centro", "grupo"];
}

/**
 * Middleware: autenticación por contraseña + multi-tenant + rol.
 *
 * Orden de checks:
 *   0. Sesión (cookie firmada `yayis_auth`, ver lib/auth-token.ts).
 *      Sin sesión válida → redirect a /login. Cubre páginas Y los POST
 *      de server actions (van a las mismas rutas). Excepciones: /login
 *      y las APIs públicas con autenticación propia.
 *   1. Si la ruta es pública (/ , /select-business, /acceso-denegado) → pasar.
 *   2. Si NO hay cookie de rol → redirect a /  (selector de rol).
 *   3. Si la URL es /[scope]/... y el rol NO permite ese scope →
 *      redirect a /acceso-denegado?scope=<scope>.
 *   4. En rutas de scope válido: inyectar header x-active-business
 *      (visible para server components/actions en esta misma request)
 *      + setear cookie business para persistencia.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 0b. APIs públicas (autenticación propia en cada handler, ej. keep-alive)
  if (PUBLIC_API_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.next();
  }
  // 0b'. Vale de consumo del invitado y canje en caja (ver PUBLIC_PAGE_PREFIXES)
  if (pathname === "/vale" || PUBLIC_PAGE_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // 0. Autenticación por contraseña compartida (fail-closed si falta
  //    APP_PASSWORD). El rol Jahnn/Kelly sigue siendo prevención de
  //    errores; ESTA es la barrera de seguridad real.
  if (!AUTH_PUBLIC_PATHS.includes(pathname)) {
    const authToken = request.cookies.get(AUTH_COOKIE)?.value;
    const now = Math.floor(Date.now() / 1000);
    // Dos llaves de dirección: la maestra y la propia de Kelly (jul-2026,
    // revocable por separado). Cualquiera de las dos = sesión completa.
    const llaveMaestra =
      (await verifyAuthToken(authToken, process.env.APP_PASSWORD, now)) ||
      (await verifyAuthToken(authToken, process.env.APP_PASSWORD_KELLY, now));
    // Usuario del personal (token v3, tabla app_users): se lee UNA vez. La firma usa el password_hash guardado:
    // desactivar al usuario o cambiar su contraseña mata la sesión aquí mismo. Fail-closed: BD caída → /login.
    let scopeUsuario: string | null = null;
    if (!llaveMaestra) {
      const userId = parseUserTokenId(authToken, now);
      if (userId !== null) {
        try {
          const sql = neon(process.env.DATABASE_URL!);
          const rows = (await sql`
            SELECT scope, password_hash FROM app_users
            WHERE id = ${userId} AND active = true
          `) as { scope: string; password_hash: string }[];
          if (rows.length > 0 && authToken && (await verifyUserToken(authToken, rows[0].password_hash, now))) {
            scopeUsuario = rows[0].scope;
          }
        } catch {
          // fail-closed
        }
      }
    }
    // Cuenta personal de la dirección (puerta única, 21-nov-2026) = mismo acceso que la llave maestra.
    // Gerencia de finanzas (22-nov-2026): lo mismo, salvo Configuración y el Sistema de Dirección.
    const esFinanzas = scopeUsuario === "finanzas";
    const valid = llaveMaestra || esFinanzas || scopeUsuario === "direccion-jahnn" || scopeUsuario === "direccion-kelly";
    if (esFinanzas && rutaBloqueadaParaFinanzas(pathname)) {
      return NextResponse.redirect(new URL("/grupo/dashboard", request.url));
    }
    if (!valid) {
      // 0c. Sesión de ADMINISTRADOR DE SEDE (token v2 con alcance).
      // Solo puede ver /[su-sede]/panel — todo lo demás (saldos,
      // reportes, movimientos, otras sedes) queda bloqueado AQUÍ, a
      // nivel de servidor, incluidos los POST de server actions.
      const scopedSecrets: Record<string, string | undefined> = {
        "admin-atelier": process.env.ADMIN_PASSWORD_ATELIER,
        "admin-fonavi": process.env.ADMIN_PASSWORD_FONAVI,
        "admin-centro": process.env.ADMIN_PASSWORD_CENTRO,
        "verif-fonavi": process.env.VERIF_PASSWORD_FONAVI,
        "verif-centro": process.env.VERIF_PASSWORD_CENTRO,
      };
      // 0d. Si no, el usuario del personal leído arriba (token v3).
      const scopedScope = (await verifyScopedToken(authToken, (s) => scopedSecrets[s], now)) ?? scopeUsuario;
      if (!scopedScope) {
        return NextResponse.redirect(new URL("/login", request.url));
      }
      // La puerta única (/inicio) es de todos: cada uno ve ahí solo sus botones.
      if (pathname === "/inicio" || pathname === "/api/pase") return NextResponse.next();
      // Dirección del Highlight y las supervisiones (Juani): no tiene
      // sede propia, cubre las tres. Se le abre SOLO /grupo/acuerdos (ahí
      // viven las Supervisiones desde el 8-dic-2026; /grupo/highlight y
      // /grupo/supervisiones solo redirigen allá) — nada de finanzas, saldos, reportes ni
      // paneles de sede. El candado es acá, a nivel de servidor, así que
      // también cubre los POST de las actions.
      // Asistentes externos (bots; 18-oct-2026): Dashboard de Grupo y Reportes para MIRAR y, desde el 12-dic-2026,
      // Acuerdos y tareas para gestionar. Del Sistema de Dirección, SOLO las metas (vista=metas), para mirar. Nada de APIs ni de paneles de sede. Las acciones que escriben cifras las
      // rechaza requireFullSession en el servidor (lib/session-access.ts).
      if (scopedScope === "lector") {
        if (pathname === "/grupo/direccion") {
          if (request.nextUrl.searchParams.get("vista") === "metas") return NextResponse.next();
          return NextResponse.redirect(new URL("/grupo/direccion?vista=metas", request.url));
        }
        const ok = ["/grupo/dashboard", "/grupo/reportes", "/grupo/acuerdos"].some((p) => pathname === p || pathname.startsWith(p + "/"));
        if (!ok) return NextResponse.redirect(new URL("/grupo/dashboard", request.url));
        return NextResponse.next();
      }
      if (scopedScope === "highlight") {
        const permitido = "/grupo/acuerdos";
        const ok =
          [permitido, "/grupo/supervisiones", "/grupo/highlight"].some((p) => pathname === p || pathname.startsWith(p + "/")) ||
          esApiConAlcance(pathname); // subir/ver las fotos de indicación y de supervisión
        if (!ok) return NextResponse.redirect(new URL(permitido, request.url));
        return NextResponse.next();
      }

      // Acuerdos y tareas (19-nov-2026): coordinadora de marketing, socias. SOLO /grupo/acuerdos.
      if (scopedScope === "equipo") {
        const ok = pathname === "/grupo/acuerdos" || pathname.startsWith("/grupo/acuerdos/");
        if (!ok) return NextResponse.redirect(new URL("/grupo/acuerdos", request.url));
        return NextResponse.next();
      }

      const [kind, sede] = scopedScope.split("-") as ["admin" | "verif", string];
      // admin → Panel de Sede completo; verif → SOLO la segunda firma.
      const allowedPrefix = kind === "admin" ? `/${sede}/panel` : `/${sede}/verificacion`;
      // El cotizador de su sede (27-dic-2026) es la otra pantalla de los administradores: grupos en las cafeterías, B2B en Atelier.
      const cotizador = kind === "admin" && pathname === `/${sede}/cotizador`;
      const permitido =
        cotizador ||
        pathname === allowedPrefix ||
        pathname.startsWith(allowedPrefix + "/") ||
        esApiConAlcance(pathname); // subir su evidencia y ver las fotos
      if (!permitido) {
        return NextResponse.redirect(new URL(allowedPrefix, request.url));
      }
      // Inyectar la sede activa (activeBusinessId); las actions re-verifican.
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set(BUSINESS_HEADER, sede);
      requestHeaders.set("x-incentives-admin", scopedScope);
      const response = NextResponse.next({ request: { headers: requestHeaders } });
      response.cookies.set(BUSINESS_COOKIE, sede, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
      return response;
    }
  } else {
    return NextResponse.next();
  }

  // 1. Rutas públicas (dentro de la sesión)
  if (PUBLIC_PATHS.includes(pathname)) {
    return NextResponse.next();
  }

  // 1b. Ruta renombrada: /[sede]/incentivos → /[sede]/panel (Panel de Sede)
  if (/^\/(fonavi|centro)\/incentivos(\/|$)/.test(pathname)) {
    return NextResponse.redirect(new URL(pathname.replace("/incentivos", "/panel"), request.url));
  }

  const segment = pathname.split("/")[1];
  const isScopeRoute = VALID_SCOPES.includes(segment as Scope);

  // 2. Sin rol → al selector raíz
  const roleCookie = request.cookies.get(ROLE_COOKIE)?.value;
  const role: Role | null = roleCookie === "admin" || roleCookie === "kelly" ? roleCookie : null;
  if (!role) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // 3. Rol no permite ese scope (Kelly intentando /atelier/...)
  if (isScopeRoute) {
    const allowed = allowedScopesForRole(role);
    if (!allowed.includes(segment as Scope)) {
      const url = new URL("/acceso-denegado", request.url);
      url.searchParams.set("scope", segment);
      return NextResponse.redirect(url);
    }
  }

  // 4. Inyectar header + cookie en rutas de scope
  if (isScopeRoute) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set(BUSINESS_HEADER, segment);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.cookies.set(BUSINESS_COOKIE, segment, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon).*)"],
};
