import { describe, it, expect } from "vitest";
import { pendientesParaInicio } from "./acuerdos-inicio";
import type { EstadoGuardado } from "./acuerdos";

const t = (id: number, estado: EstadoGuardado, fechaLimite: string) => ({ id, que: `Tarea ${id}`, estado, fechaLimite });
const HOY = "2026-12-09";

describe("aviso de tareas en /inicio", () => {
  it("cuenta solo lo que espera algo de la persona: no iniciado y en progreso", () => {
    const r = pendientesParaInicio([t(1, "pendiente", "2026-12-20"), t(2, "en_proceso", "2026-12-15"), t(3, "por_confirmar", "2026-12-01"), t(4, "cumplido", "2026-12-01"), t(5, "anulado", "2026-12-01")], HOY);
    expect(r.total).toBe(2);
    expect(r.vencidas).toBe(0);
  });

  it("una tarea pasada de fecha sin hacer cuenta como vencida y va primero (el caso del desayuno de Atelier)", () => {
    const r = pendientesParaInicio([t(1, "pendiente", "2026-12-20"), t(2, "pendiente", "2026-12-02")], HOY);
    expect(r.vencidas).toBe(1);
    expect(r.primeras[0]).toMatchObject({ id: 2, vencida: true });
  });

  it("muestra hasta tres y sin tareas no hay nada que avisar", () => {
    const muchas = [1, 2, 3, 4, 5].map((i) => t(i, "pendiente", `2026-12-1${i}`));
    expect(pendientesParaInicio(muchas, HOY).primeras).toHaveLength(3);
    expect(pendientesParaInicio(muchas, HOY).total).toBe(5);
    expect(pendientesParaInicio([], HOY)).toEqual({ total: 0, vencidas: 0, primeras: [], comentarios: 0 });
    // 10-dic-2026: los comentarios nuevos viajan aparte, aunque no haya tareas abiertas.
    expect(pendientesParaInicio([], HOY, 2).comentarios).toBe(2);
  });
});
