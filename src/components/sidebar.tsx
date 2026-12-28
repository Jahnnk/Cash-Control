"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useMemo, useSyncExternalStore } from "react";
import {
  LayoutDashboard,
  Users,
  BarChart3,
  PieChart,
  Settings,
  Menu,
  X,
  Handshake,
  ChevronDown,
  RefreshCcw,
  LogOut,
  User,
  Banknote,
  Package,
  Trophy,
  House,
  Truck,
  Medal,
  Compass,
  ListChecks,
  ClipboardList,
  ChefHat,
  Ticket,
  Wheat,
  BookOpen,
  Calculator,
} from "lucide-react";
import { BUSINESS_THEMES, type ScopeCode } from "@/lib/business-theme";
import { clearRole } from "@/app/actions/role";
import { logout } from "@/app/actions/auth";
import { usePorAprobar } from "@/components/cotizador/usar-por-aprobar";

type ScopeKey = ScopeCode;

export type NavItem = {
  segment: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

export type NavSeccion = {
  /** Título chico de la sección (null = sin título: lo principal, arriba). */
  titulo: string | null;
  items: NavItem[];
};

const I = {
  dashboard: { segment: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  reportes: { segment: "reportes", label: "Reportes", icon: BarChart3 },
  direccion: { segment: "direccion", label: "Sistema de Dirección", icon: Compass },
  productos: { segment: "productos", label: "Productos", icon: Package },
  // La carta impresa con costo y veredicto por producto (10-dic-2026): ingeniería de menú de las cafeterías.
  carta: { segment: "carta", label: "La carta", icon: BookOpen },
  // 8-dic-2026: «Gastos del mes» (gastos por categoría contra presupuesto + préstamos); la ruta sigue siendo /presupuesto.
  presupuesto: { segment: "presupuesto", label: "Gastos del mes", icon: PieChart },
  acuerdos: { segment: "acuerdos", label: "Acuerdos y tareas", icon: ClipboardList },
  incentivos: { segment: "incentivos", label: "Bonos e Incentivos", icon: Medal },
  // La base de las recetas (24-nov-2026): precio, categoría y críticos de cada insumo.
  insumos: { segment: "insumos", label: "Insumos y packaging", icon: Wheat },
  recetas: { segment: "recetas", label: "Recetas y costos", icon: ChefHat },
  porDefinir: { segment: "por-definir", label: "Por definir", icon: ListChecks },
  panel: { segment: "panel", label: "Panel de Sede", icon: Trophy },
  // Solo dirección y solo mirar (21-nov-2026): los administradores registran todo en Control de Caja.
  preciosCompra: { segment: "precios-compra", label: "Precios de compra", icon: Truck },
  // Primer cliente (22-nov-2026): vales de consumo digitales, solo cafeterías.
  vales: { segment: "vales", label: "Vales de consumo", icon: Ticket },
  // Combos para grupos con margen mínimo, mensaje y Word (27-dic-2026): las dos cafeterías; Atelier, el de clientes B2B (28-dic-2026); Grupo, los dos.
  cotizador: { segment: "cotizador", label: "Cotizador de grupos", icon: Calculator },
  cotizadorB2B: { segment: "cotizador", label: "Cotizador B2B", icon: Calculator },
  cotizadores: { segment: "cotizador", label: "Cotizadores", icon: Calculator },
  clientes: { segment: "clientes", label: "Clientes", icon: Users },
  porCobrar: { segment: "fonavi", label: "Cobros entre sedes", icon: Handshake },
  prestamos: { segment: "prestamos-socio", label: "Préstamos socio", icon: Banknote },
} satisfies Record<string, NavItem>;

/** Configuración va aparte, abajo del todo: es de vez en cuando, no del día a día. */
export const CONFIGURACION: NavItem = { segment: "configuracion", label: "Configuración", icon: Settings };

/**
 * El menú por secciones, agrupado por PARA QUÉ se entra (rediseño UX, 8-oct-2026: once opciones
 * en una sola lista obligaban a leerlas todas). Órdenes pedidos por Jahnn que se respetan:
 * en Grupo, Reportes justo debajo de Dashboard y Productos justo debajo de Sistema de Dirección.
 */
const SEDE = (atelier: boolean): NavSeccion[] => [
  { titulo: null, items: atelier ? [I.dashboard, I.panel, I.cotizadorB2B] : [I.dashboard, I.panel, I.cotizador] },
  // Atelier: Clientes es lo de Byte (quién compra y cuánto te deben), junto a los análisis (8-oct-2026).
  { titulo: "Análisis", items: atelier ? [I.reportes, I.productos, I.clientes, I.presupuesto] : [I.reportes, I.productos, I.presupuesto] },
  // 8-dic-2026 (pedido de Jahnn: menos apartados sin uso): salen del menú Propinas (nadie asignó ni pagó
  // una propina en la app; sus datos los siguen leyendo Reportes) y Registro manual (sin uso desde agosto,
  // todo entra con el Excel; la pantalla sigue abierta desde el Reporte mensual y la revisión del banco).
  ...(atelier ? [{ titulo: "Datos", items: [I.porCobrar, I.prestamos] }] : []),
];

export const MENU: Record<ScopeKey, NavSeccion[]> = {
  grupo: [
    { titulo: null, items: [I.dashboard, I.reportes] },
    // Productos vive dentro de La carta desde el 11-dic-2026 (buscador, ventas por carta, «Ventas y datos»).
    { titulo: "Dirección", items: [I.direccion, I.carta, I.presupuesto, I.preciosCompra, I.vales, I.cotizadores] },
    // Highlight y Supervisiones viven dentro de Acuerdos y tareas desde el 8-dic-2026 (pedido de Jahnn).
    { titulo: "Equipo", items: [I.acuerdos, I.incentivos] },
    { titulo: "Datos", items: [I.insumos, I.recetas, I.porDefinir] },
  ],
  atelier: SEDE(true),
  fonavi: SEDE(false),
  centro: SEDE(false),
};

/** Las entradas del menú de un alcance, en su orden (Configuración al final). */
export function navPara(scope: ScopeKey): NavItem[] {
  return [...MENU[scope].flatMap((s) => s.items), CONFIGURACION];
}

function scopeFromPathname(pathname: string): ScopeKey | null {
  const seg = pathname.split("/")[1];
  if (seg === "atelier" || seg === "fonavi" || seg === "centro" || seg === "grupo") return seg;
  return null;
}

/**
 * Lee la cookie yayis_role del lado cliente. La cookie no es httpOnly
 * (decisión del prompt) para que esta lectura funcione.
 */
function readRoleCookie(): "admin" | "kelly" | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(/(?:^|;\s*)yayis_role=([^;]+)/);
  if (!m) return null;
  const v = decodeURIComponent(m[1]);
  return v === "admin" || v === "kelly" ? v : null;
}

/**
 * Pista de sesión con alcance (admin de sede / verificador), seteada en
 * el login. SOLO afecta qué muestra el menú — la seguridad real vive en
 * el middleware y las server actions. Sin ella, un admin de sede ve el
 * menú completo y cada clic lo rebota a su panel (parece un bug).
 */
function readScopeHintCookie(): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(/(?:^|;\s*)yayis_scope=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** La cookie solo cambia con un login (navegación completa) — no hay
 * nada a lo que suscribirse. */
function subscribeNever(): () => void {
  return () => {};
}

function ItemMenu({ item, href, activo, onClick, aviso = 0 }: { item: NavItem; href: string; activo: boolean; onClick: () => void; /** Cuántas cosas esperan ahí. */ aviso?: number }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={activo ? "page" : undefined}
      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
        activo ? "bg-white/[0.18] text-white font-semibold" : "text-white/80 font-medium hover:bg-white/10 hover:text-white"
      }`}
    >
      <item.icon className="w-[18px] h-[18px] shrink-0" />
      {item.label}
      {aviso > 0 && <span className="ml-auto rounded-full bg-amber-400 px-1.5 py-0.5 text-[11px] font-bold leading-none text-gray-900" aria-label={`${aviso} por aprobar`}>{aviso}</span>}
    </Link>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  // La cookie es una fuente externa a React: useSyncExternalStore la lee
  // de forma segura para la hidratación (en el servidor devuelve null).
  const scopeHint = useSyncExternalStore(
    subscribeNever,
    readScopeHintCookie,
    () => null,
  );
  // Igual con el rol (Jahnn/Kelly): leerlo directo al dibujar daba «Usuario» en el servidor y
  // «Jahnn» en el navegador, y React rehacía la página entera al cargar.
  const role = useSyncExternalStore(subscribeNever, readRoleCookie, () => null);

  const scope = scopeFromPathname(pathname);
  const isScopedAdmin = scopeHint?.startsWith("admin-") ?? false;
  const isScopedVerif = scopeHint?.startsWith("verif-") ?? false;
  // Juani: el middleware solo le abre Acuerdos y tareas (ahí están las Supervisiones).
  const isScopedHighlight = scopeHint === "highlight";
  // Asistentes externos (bots): Dashboard, Reportes, Metas y Acuerdos y tareas de Grupo.
  const isLector = scopeHint === "lector";
  // Coordinadora de marketing, socias: solo Acuerdos y tareas.
  const isEquipo = scopeHint === "equipo";
  // Gerencia de finanzas: todo el menú menos Sistema de Dirección y Configuración (el middleware igual los bloquea).
  const isFinanzas = scopeHint === "finanzas";
  // useMemo SIEMPRE se llama en el mismo orden — no condicional.
  const secciones = useMemo((): NavSeccion[] => {
    if (!scope) return [];
    // Admin de sede: su Panel y el cotizador — el resto del menú lo rebotaría. Juani: Acuerdos y tareas.
    const permitido = isScopedAdmin ? ["panel", "cotizador"] : isScopedHighlight ? ["acuerdos"] : isLector ? ["dashboard", "reportes", "direccion", "acuerdos"] : isEquipo ? ["acuerdos"] : null;
    if (!permitido) {
      if (!isFinanzas) return MENU[scope];
      return MENU[scope].map((sec) => ({ ...sec, items: sec.items.filter((i) => i.segment !== "direccion") })).filter((sec) => sec.items.length > 0);
    }
    const items = MENU[scope].flatMap((s) => s.items).filter((i) => permitido.includes(i.segment))
      // Del Sistema de Dirección, los asistentes solo ven las metas.
      .map((i) => (isLector && i.segment === "direccion" ? { ...i, label: "Metas" } : i));
    return [{ titulo: null, items }];
  }, [scope, isScopedAdmin, isScopedHighlight, isLector, isEquipo, isFinanzas]);
  const conConfiguracion = !isScopedAdmin && !isScopedHighlight && !isLector && !isEquipo && !isFinanzas;

  // Cotizaciones por aprobar: solo Jahnn (sin pista de alcance y con su rol); el servidor lo vuelve a revisar.
  const porAprobar = usePorAprobar(scope === "grupo" && !scopeHint && role !== "kelly");

  // Verificador: su única pantalla (/[sede]/verificacion) no está en el
  // menú — un sidebar vacío solo estorba en el celular.
  if (!scope || isScopedVerif) return null;

  const theme = BUSINESS_THEMES[scope];
  const ScopeIcon = theme.icon;
  const isKelly = role === "kelly";

  function hrefFor(segment: string) {
    return `/${scope}/${segment}`;
  }
  function coincide(segment: string) {
    return pathname === hrefFor(segment) || pathname.startsWith(hrefFor(segment) + "/");
  }
  /** Se marca solo la entrada más específica: en /panel/proveedores, «Proveedores» y no también «Panel de Sede». */
  function isActive(segment: string) {
    if (!coincide(segment)) return false;
    return !secciones.some((sec) => sec.items.some((i) => i.segment !== segment && i.segment.startsWith(segment + "/") && coincide(i.segment)));
  }

  return (
    <>
      {/* Mobile hamburger */}
      <button
        onClick={() => setOpen(true)}
        className="fixed top-2 left-2 z-50 lg:hidden bg-white rounded-lg p-2 shadow-md"
        aria-label="Abrir menú"
        style={{ color: theme.color }}
      >
        <Menu className="w-5 h-5" />
        {porAprobar > 0 && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-amber-500" aria-label={`${porAprobar} cotizaciones por aprobar`} />}
      </button>

      {open && (
        <div className="fixed inset-0 bg-black/30 z-40 lg:hidden" onClick={() => setOpen(false)} />
      )}

      <aside
        className={`fixed top-0 left-0 h-full w-64 text-white z-50 flex flex-col transition-all duration-200 ease-out lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
        style={{ backgroundColor: theme.color }}
      >
        {/* Header — switcher con dot del color del negocio */}
        <div className="relative border-b border-white/10">
          <button
            onClick={() => !isScopedAdmin && !isLector && !isEquipo && setSwitcherOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-3 p-4 hover:bg-white/5 transition-colors text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <ScopeIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{theme.label}</div>
                <div className="text-[11px] text-white/70 truncate">{theme.description}</div>
              </div>
            </div>
            {!isScopedAdmin && !isLector && !isEquipo && (
              <ChevronDown className={`w-4 h-4 text-white/60 transition-transform shrink-0 ${switcherOpen ? "rotate-180" : ""}`} />
            )}
          </button>

          {switcherOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setSwitcherOpen(false)} />
              <div className="absolute z-50 left-3 right-3 mt-1 bg-white text-gray-900 rounded-xl shadow-lg border border-gray-200 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                {(["atelier", "fonavi", "centro"] as ScopeKey[])
                  .filter((s) => !(isKelly && s === "atelier"))
                  .map((s) => {
                    const m = BUSINESS_THEMES[s];
                    const Icon = m.icon;
                    const current = s === scope;
                    return (
                      <Link
                        key={s}
                        href={`/${s}/dashboard`}
                        onClick={() => { setSwitcherOpen(false); setOpen(false); }}
                        className="flex items-center gap-3 px-3 py-2.5 hover:bg-gray-50 transition-colors"
                        style={current ? { backgroundColor: m.colorSoft } : undefined}
                      >
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                        <Icon className="w-4 h-4 text-gray-500" />
                        <span className={`text-sm ${current ? "font-semibold" : "text-gray-800"}`} style={current ? { color: m.color } : undefined}>
                          {m.label}
                        </span>
                      </Link>
                    );
                  })}
                <div className="border-t border-gray-100" />
                <Link
                  href="/grupo/dashboard"
                  onClick={() => { setSwitcherOpen(false); setOpen(false); }}
                  className="flex items-center gap-3 px-3 py-2.5 hover:bg-gray-50 transition-colors"
                  style={scope === "grupo" ? { backgroundColor: BUSINESS_THEMES.grupo.colorSoft } : undefined}
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: BUSINESS_THEMES.grupo.color }} />
                  <BarChart3 className="w-4 h-4 text-gray-500" />
                  <span className={`text-sm ${scope === "grupo" ? "font-semibold" : "text-gray-800"}`} style={scope === "grupo" ? { color: BUSINESS_THEMES.grupo.color } : undefined}>
                    Grupo Yayi&apos;s
                  </span>
                </Link>
                <div className="border-t border-gray-100" />
                <Link
                  href="/select-business"
                  onClick={() => { setSwitcherOpen(false); setOpen(false); }}
                  className="flex items-center gap-3 px-3 py-2.5 hover:bg-gray-50 transition-colors text-gray-600"
                >
                  <RefreshCcw className="w-4 h-4" />
                  <span className="text-sm">Cambiar negocio</span>
                </Link>
              </div>
            </>
          )}

          <button
            onClick={() => setOpen(false)}
            className="lg:hidden absolute top-4 right-4 p-1 hover:bg-white/10 rounded"
            aria-label="Cerrar menú"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-3 overflow-y-auto" aria-label="Menú">
          {/* Puerta única (21-nov-2026): volver al inicio, donde están todas las apps de cada persona. */}
          <div className="mb-3 border-b border-white/10 pb-3">
            <ItemMenu item={{ segment: "inicio", label: "Inicio · todas mis apps", icon: House }} href="/inicio" activo={false} onClick={() => setOpen(false)} />
          </div>
          {secciones.map((sec, k) => (
            <div key={sec.titulo ?? k} className={k > 0 ? "mt-4" : ""}>
              {sec.titulo && (
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">{sec.titulo}</div>
              )}
              <div className="space-y-0.5">
                {sec.items.map((item) => <ItemMenu key={item.segment} item={item} href={hrefFor(item.segment)} activo={isActive(item.segment)} onClick={() => setOpen(false)} aviso={item.segment === "cotizador" ? porAprobar : 0} />)}
              </div>
            </div>
          ))}
        </nav>

        {/* Abajo, lo de vez en cuando: Configuración, quién está usando el sistema y cerrar sesión. */}
        <div className="border-t border-white/10 px-3 py-2 space-y-0.5">
        {conConfiguracion && (
          <>
            <ItemMenu item={CONFIGURACION} href={hrefFor(CONFIGURACION.segment)} activo={isActive(CONFIGURACION.segment)} onClick={() => setOpen(false)} />
            <form action={clearRole}>
              <button
                type="submit"
                title="Cambiar usuario"
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] text-white/65 hover:bg-white/10 hover:text-white transition-colors text-left"
              >
                <User className="w-4 h-4 shrink-0" />
                <span className="truncate">{role ? (role === "admin" ? "Jahnn" : "Kelly") : "Usuario"}</span>
                <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-white/45"><RefreshCcw className="w-3.5 h-3.5" />Cambiar</span>
              </button>
            </form>
          </>
        )}
          {/* Cerrar sesión (18-oct-2026): para todos, también los administradores de sede. */}
          <form action={logout}>
            <button
              type="submit"
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] text-white/65 hover:bg-white/10 hover:text-white transition-colors text-left"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Cerrar sesión</span>
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
