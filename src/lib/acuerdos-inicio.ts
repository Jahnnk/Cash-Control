/**
 * Aviso de tareas en /inicio (9-dic-2026). Caso real: Luis trabaja en Control de Caja y nunca abría su Panel de
 * Sede, así que una tarea vencida pasó una semana sin que la viera. La puerta es lo primero que ve cada
 * persona al entrar: ahí se le dice cuántas tareas tiene abiertas, cuáles vencieron y dónde verlas.
 *
 * Cuenta las que esperan algo de la persona: No iniciado y En progreso (también las devueltas, que vuelven a
 * En progreso). «Por revisar» no: ya la entregó y espera a la dirección.
 */
import { estadoVisible, ordenAcuerdos, type AcuerdoBase, type Prioridad } from "./acuerdos";

export type TareaInicio = { id: number; que: string; fechaLimite: string; vencida: boolean };
export type PendientesInicio = { total: number; vencidas: number; primeras: TareaInicio[] };

export const MAX_EN_INICIO = 3;

export function pendientesParaInicio<T extends AcuerdoBase & { id: number; que: string; prioridad?: Prioridad }>(
  acuerdos: T[], hoy: string,
): PendientesInicio {
  const abiertas = ordenAcuerdos(acuerdos.filter((a) => a.estado === "pendiente" || a.estado === "en_proceso"), hoy);
  const conVencida = abiertas.map((a) => ({ id: a.id, que: a.que, fechaLimite: a.fechaLimite, vencida: estadoVisible(a, hoy) === "vencido" }));
  return {
    total: abiertas.length,
    vencidas: conVencida.filter((a) => a.vencida).length,
    primeras: conVencida.slice(0, MAX_EN_INICIO),
  };
}
