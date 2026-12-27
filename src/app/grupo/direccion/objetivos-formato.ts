/** Objetivos mensuales · cómo se escriben los meses, los montos y los porcentajes en la pantalla. */

export const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
export const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1];
/** «2027-01-17» → «17/01». */
export const diaMes = (fecha: string) => `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
/** Sin decimales: las tarjetas. */
export const soles = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.round(Math.abs(n)).toLocaleString("es-PE")}`;
/** Con céntimos: el detalle y el formulario. */
export const soles2 = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.abs(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const pct1 = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
export const puntos = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)} pts`;
