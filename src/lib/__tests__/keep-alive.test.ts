import { afterEach, describe, expect, it, vi } from "vitest";

// Si la ruta vuelve a tocar la base, el import o la consulta revientan aquí.
vi.mock("@/db", () => { throw new Error("keep-alive no debe usar la base"); });
vi.mock("@neondatabase/serverless", () => { throw new Error("keep-alive no debe usar Neon"); });

import { GET } from "@/app/api/keep-alive/route";

const URL_BASE = "http://localhost/api/keep-alive";

describe("keep-alive apagado", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("responde OK sin tocar la base", async () => {
    vi.stubEnv("KEEP_ALIVE_TOKEN", "prueba");
    const r = await GET(new Request(`${URL_BASE}?token=prueba`));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, skipped: true });
  });

  it("sin clave correcta, o sin clave configurada, rechaza", async () => {
    vi.stubEnv("KEEP_ALIVE_TOKEN", "prueba");
    expect((await GET(new Request(`${URL_BASE}?token=otra`))).status).toBe(401);
    vi.stubEnv("KEEP_ALIVE_TOKEN", "");
    expect((await GET(new Request(`${URL_BASE}?token=`))).status).toBe(401);
  });
});
