<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Empezar aquí

**Si eres un agente nuevo en este repo (Codex, Claude u otro): lee
`docs/CONTEXTO.md` ANTES de trabajar.** Ahí está quién es el usuario y
cómo comunicarse con él (no es programador, siempre en español), las
lecciones aprendidas a golpes, el mapa del dominio y el estado actual.
Este archivo (AGENTS.md) cubre las reglas de ramas, deploy y auth.

# Flujo de ramas y deploys

## Ramas

- **`main`** → producción. Auto-deploya a `cash-control-delta.vercel.app`
  (dominio asignado real — verificado jul-2026; `cash-control.vercel.app`
  devuelve 404, no usarlo).
- **`staging`** → preview/validación. Auto-deploya al dominio
  `cash-control-git-staging-jahnnki-6716s-projects.vercel.app`
  (auto-generado por Vercel; reemplazar acá si se configura un alias
  más limpio en Vercel Settings → Domains).

## Reglas de push

| Origen del cambio | Rama destino | Autorizado para pushear |
|---|---|---|
| Claude Code | `staging` | ✅ Sí, automático tras cada commit |
| Claude Code | `main` (merge de staging) | ✅ Sí, sin pedir OK — ver abajo (decisión de Jahnn, 01-ago-2026) |
| Jahnn (Terminal) | `staging` | ✅ Sí |
| Jahnn (GitHub UI o Terminal) | `main` (vía merge de staging) | ✅ Sí |

**Cambio de política (01-ago-2026):** Jahnn pidió explícitamente que
Claude Code haga el merge `staging → main` por su cuenta, sin esperar
confirmación — "al final siempre termino aplastando el botón, es una
pérdida de tiempo". Esto aplica a cambios de código normales (UI,
lógica, refactors, features) una vez que el CI de `staging` está en
verde. Las excepciones de abajo (migraciones, DELETEs, mutaciones
masivas) siguen requiriendo snapshot Neon + OK explícito de Jahnn —
esa parte NO cambió.

## Flujo estándar

1. Claude Code trabaja sobre `staging`:
   ```bash
   git checkout staging
   # ... edits + commit ...
   git push origin staging
   ```
2. Vercel detecta el push y deploya al dominio de staging (~1-2 min).
3. Claude Code verifica que el CI ("Tests") de `staging` quede en verde.
4. Si el cambio no requiere snapshot Neon (ver excepciones abajo),
   Claude Code promueve directo a producción sin pedir OK:
   ```bash
   git checkout main
   git merge staging
   git push origin main
   ```
5. Vercel deploya producción automáticamente. Claude Code avisa a
   Jahnn que ya quedó en producción (no que "está listo para revisar").

## Reglas duras

- Claude Code **SIEMPRE** trabaja sobre `staging` para hacer los cambios.
- Si Claude Code se encuentra en `main` por error, debe cambiar a
  `staging` antes de commitear (`git checkout staging`).
- Tras cada commit en `staging`, Claude Code hace
  `git push origin staging`, confirma CI verde, y luego mergea a `main`
  sin pedir permiso — salvo que el cambio caiga en las excepciones de
  "Base de datos compartida" (migraciones, DELETEs, mutaciones masivas),
  donde el candado de snapshot + OK explícito de Jahnn sigue vigente.

## Base de datos compartida (riesgo a conocer)

Por ahora `staging` y `main` apuntan a la MISMA base de datos Neon
(misma `DATABASE_URL` en ambos deploys de Vercel). Cambios de datos
hechos vía la app en staging afectan también a producción.

- ✅ Aceptable: cambios de UI, lógica de presentación, queries
  read-only, refactors de código sin migración.
- ⚠️ Requiere snapshot Neon + OK explícito de Jahnn:
  - Migraciones de schema (`ALTER TABLE` aunque sea idempotente).
  - Re-imports de datos.
  - UPDATEs / DELETEs masivos.
  - Cualquier mutación de tabla compartida.

Para aislar la BD de staging en el futuro: crear una rama Neon
dedicada para staging y override de `DATABASE_URL` en Vercel Project
Settings → Environment Variables (scope: Preview deployments).

# Autenticación por contraseña compartida

La app entera (páginas + server actions) está detrás de una contraseña
única verificada en `src/middleware.ts` con cookie firmada
(`yayis_auth`, HMAC-SHA256, 30 días — ver `src/lib/auth-token.ts`).
El selector de rol Jahnn/Kelly sigue existiendo DETRÁS del login y es
prevención de errores, no seguridad.

## Variable de entorno

`APP_PASSWORD` — la contraseña maestra de Jahnn. `APP_PASSWORD_KELLY`
(opcional) — la llave PROPIA de Kelly con el mismo poder de dirección,
revocable por separado (cambiarla solo invalida sus sesiones; además la
deja directo en su rol). Ambas en Vercel para **Production y Preview**
(y en `.env.local` para dev).
**Fail-closed:** si falta, nadie puede entrar (la pantalla de login
lo avisa). Cambiar la contraseña invalida todas las sesiones activas
(la cookie se firma con la propia contraseña).

Excepciones sin login: `/login` y `/api/keep-alive` (token propio).

## Sesiones con alcance (tokens v2)

Además de la contraseña completa existen contraseñas POR SEDE que crean
tokens v2 (`v2.<exp>.<scope>.<firma>`, firmados con la contraseña del
scope — ver `src/lib/auth-token.ts` y `src/lib/session-access.ts`):

| Scope | Env var | Acceso permitido |
|---|---|---|
| `admin-atelier` | `ADMIN_PASSWORD_ATELIER` | `/atelier/panel` (supervisora operativa) |
| `admin-fonavi` | `ADMIN_PASSWORD_FONAVI` | `/fonavi/panel` |
| `admin-centro` | `ADMIN_PASSWORD_CENTRO` | `/centro/panel` |
| `verif-fonavi` | `VERIF_PASSWORD_FONAVI` | `/fonavi/verificacion` |
| `verif-centro` | `VERIF_PASSWORD_CENTRO` | `/centro/verificacion` |

Desde el 27-dic-2026, `admin-fonavi` y `admin-centro` también abren el
Cotizador de grupos de su sede (`/{sede}/cotizador`); desde el 28-dic-2026,
`admin-atelier` abre el Cotizador B2B (`/atelier/cotizador`).

El middleware bloquea todo fuera del prefijo permitido y las server
actions re-verifican con `getSessionRole()` de
`src/lib/session-access.ts` — ÚNICA fuente de verdad para resolver la
sesión en actions (no re-implementar el switch de contraseñas en cada
archivo). Fail-closed: scope sin env var nunca valida. La cookie
`yayis_scope` (no-httpOnly) es solo una pista de UI para el sidebar,
NUNCA seguridad.

## Usuarios del personal (tokens v3, tabla `app_users`)

Desde jul-2026 la dirección gestiona los accesos del personal en
**Grupo → Configuración** (`/grupo/configuracion`), sin tocar Vercel:

- Cada persona tiene SU contraseña (generada, nunca elegida; se muestra
  UNA vez y solo se guarda el hash scrypt `s1.<salt>.<hash>`).
- Tokens `v3.<exp>.<userId>.<firma>` firmados con el `password_hash`
  guardado → cambiar la contraseña o desactivar (`active=false`)
  invalida las sesiones AL INSTANTE (middleware y actions releen la
  fila en cada request).
- Roles posibles: los scopes del personal (tabla arriba) y, desde el
  21-nov-2026 (puerta única, decisión de Jahnn), `direccion-jahnn` y
  `direccion-kelly`: cuentas personales con el mismo acceso que la llave
  maestra (getSessionRole → `{kind:"full"}`; el middleware las deja pasar).
  La llave maestra (`APP_PASSWORD`) sigue en Vercel solo para emergencias.
- Rol `finanzas` (22-nov-2026): la gerencia de finanzas. Sesión `{kind:"full", quien:"kelly", finanzas:true}`:
  ve todo menos Configuración (de cualquier sede) y el Sistema de Dirección (`rutaBloqueadaParaFinanzas` en el
  middleware; `requireDireccionTotal()` en las actions de usuarios, matriz, reserva y corte de datos).
  `direccion-kelly` ya no se ofrece.
- Cada cuenta puede tener `email` (único). Con correo, el login prueba SOLO
  esa cuenta; sin correo, sigue el flujo de siempre (la contraseña sola).
  El correo es el que reconoce a la persona en Envíos, Planilla y Producción.
- Las env vars por sede (tabla arriba) siguen valiendo como legado;
  la pantalla de usuarios avisa cuáles siguen configuradas para
  borrarlas al terminar la migración de personas.
- Migración: `scripts/migrations/2026-07-15-app-users.sql`.

# Keep-Alive Cron (APAGADO desde el 13-dic-2026)

`GET /api/keep-alive` hacía un `SELECT 1` para que Neon no se suspendiera
de 8 AM a 8 PM. Jahnn pidió apagarlo: ahora responde
`{ok:true, skipped:true}` **sin tocar la base**. La tarea de cron-job.org
sigue llamando cada 5 minutos, pero ya no gasta Neon. Borrarla es opcional.

## Por qué (medido el 13-dic-2026)

Neon Free da 100 CU-horas al mes POR PROYECTO y suspende la base tras
5 minutos sin consultas (fijo en Free). El cómputo mínimo es 0.25 CU:
1 hora despierta = 0.25 CU-horas.

- Solo el cron: 12 h/día × 0.25 = ~90 CU-horas al mes.
- 11 y 12-dic: base despierta ~14 h/día con cron; ~6.4 h/día si solo
  contara el uso real (estimado con los registros de Vercel).
- Al agotar el cupo, Neon suspende la base y la app deja de funcionar.

El costo de tenerlo apagado: la primera consulta tras una pausa espera a
que la base despierte (Neon habla de unos cientos de milisegundos; la única
medición nuestra, desde una laptop el 13-dic, tardó 5 segundos). Las
otras apps de Yayi's usan proyectos de Neon distintos.

La ruta sigue pidiendo `KEEP_ALIVE_TOKEN` (en Vercel), por query `?token=`
o header `x-keep-alive-token`. Para volver a encenderlo hace falta el OK
de Jahnn: habría que revertir el cambio de la ruta.

# Snapshot Neon antes de DELETE en producción

Antes de cualquier `DELETE` en producción, debe existir un snapshot Neon
manual reciente (< 24h). Si no es posible crear snapshot desde el agent,
pausar la operación y solicitar al usuario que cree uno manualmente desde
la consola de Neon (https://console.neon.tech) antes de proceder.

Aplica a:
- Scripts en `scripts/audit/*` que ejecuten `DELETE` con `--apply`.
- Cualquier `db.execute(sql\`DELETE ...\`)` ad-hoc.
- Tareas de cleanup masivo (huérfanos, duplicados, batches rolled-back).

NO aplica a:
- Soft-deletes vía `archived = true`.
- DELETE dentro de `executeExcelImport` y similares — tienen idempotencia
  por diseño (DELETE WHERE imported_from_excel = true seguido de INSERT
  en la misma operación), no son destructivos en producción.

# Convenciones técnicas

## Parsers de Excel

Detectar columnas dinámicamente leyendo el header, nunca asumir offsets
fijos. El rango `!ref` de Excel cambia según si la columna A tiene datos
o no, lo que rompe parsers basados en posiciones absolutas.

Patrón a seguir (ver `src/lib/control-vtas-parser.ts`):

```ts
const headerRow = rows[0] ?? [];
let dateColIdx = -1;
for (let c = 0; c < headerRow.length; c++) {
  if (typeof headerRow[c] === "string" && /^\s*fecha\s*$/i.test(headerRow[c])) {
    dateColIdx = c;
    break;
  }
}
if (dateColIdx === -1) {
  errores.push(`No encontré columna 'Fecha' en '${sheetName}'.`);
  return emptyResult(errores, warnings);
}
// El resto de columnas se derivan relativas a dateColIdx (idx+1, idx+2…).
```

Además, loggear el offset detectado al inicio del parser para auditoría
posterior en logs de Vercel:

```ts
console.log(
  `[parser-name] sheetName="${sheetName}" dateColIdx=${dateColIdx} headerRow.length=${headerRow.length}`,
);
```

Caso histórico (Prompt 19): el parser de Control de VTAS asumía
`row[0] = Fecha` validado contra Fonavi (`!ref=B1:L211`, idx 0 = col B).
En Centro (`!ref=A1:L211`, idx 0 = col A vacía) producía 0 días
silenciosamente. El bug pasó desapercibido en producción hasta que el
usuario notó que el card "Ventas Byte" caía al fallback legacy tras
re-importar.
