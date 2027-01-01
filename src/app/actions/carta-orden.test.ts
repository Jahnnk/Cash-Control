/** Guardar el orden de la carta, probado en el SERVIDOR (la action de verdad, con la base simulada). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ role: null as unknown, falla: false, consultas: [] as { q: string; v: unknown[] }[] }));
vi.mock("@/lib/session-access", () => ({
  getSessionRole: async () => m.role,
  requireFullSession: async () => (m.role as { kind?: string } | null)?.kind === "full",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@neondatabase/serverless", () => ({
  neon: () => async (q: TemplateStringsArray, ...v: unknown[]) => {
    if (m.falla) throw new Error("sin base");
    m.consultas.push({ q: q.join("?"), v });
    return [];
  },
}));
import { guardarOrdenCarta } from "./carta";

beforeEach(() => { m.role = { kind: "full", quien: "jahnn" }; m.falla = false; m.consultas = []; });

describe("guardarOrdenCarta", () => {
  it("la dirección guarda con UNA consulta, solo su sección", async () => {
    expect(await guardarOrdenCarta({ seccion: "Postres", refs: ["b", "a"] })).toEqual({ ok: true });
    expect(m.consultas).toHaveLength(1);
    expect(m.consultas[0].q).toContain("app_settings.value || EXCLUDED.value");
    expect(m.consultas[0].v).toEqual(["carta_orden", JSON.stringify({ Postres: ["b", "a"] }), "Jahnn"]);
  });
  it("nadie más puede: ni administrador, ni verificador, ni equipo, ni lectura, ni sin sesión", async () => {
    for (const role of [null, { kind: "admin", sede: 2 }, { kind: "verif", sede: 3 }, { kind: "equipo" }, { kind: "highlight" }, { kind: "lector" }]) {
      m.role = role;
      expect((await guardarOrdenCarta({ seccion: "Postres", refs: ["a"] })).ok).toBe(false);
    }
    expect(m.consultas).toHaveLength(0);
  });
  it("una lista mala no llega a la base", async () => {
    expect((await guardarOrdenCarta({ seccion: "Postres", refs: ["a", "a"] })).ok).toBe(false);
    expect((await guardarOrdenCarta(undefined as never)).ok).toBe(false);
    expect(m.consultas).toHaveLength(0);
  });
  it("si la base falla, avisa en vez de reventar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.falla = true;
    expect((await guardarOrdenCarta({ seccion: "Postres", refs: ["a"] })).ok).toBe(false);
  });
});
