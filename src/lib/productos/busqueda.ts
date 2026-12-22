/**
 * Búsqueda de productos (pedido de Jahnn, 22-dic-2026): «si pongo croissant, que encuentre Pollo & Pecanas aunque no
 * tenga ese nombre». Una sola regla para todos los buscadores de carta y recetas. Lógica pura.
 *   · Sin tildes ni mayúsculas, y sin letras dobles: «croisant» = «croissant».
 *   · Singular o plural: «croissants» = «croissant», «panes» = «pan».
 *   · Todas las palabras tienen que estar, en cualquier orden y en cualquiera de los textos (nombre, sección…).
 */

const limpio = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/([a-z])\1+/g, "$1");

/** Las formas de una palabra buscada: tal cual y en singular. */
function formas(palabra: string): string[] {
  const f = [palabra];
  if (palabra.length > 3 && palabra.endsWith("s")) f.push(palabra.slice(0, -1));
  if (palabra.length > 4 && /[^aeiou]es$/.test(palabra)) f.push(palabra.slice(0, -2));
  return f;
}

/** Prepara lo escrito una vez; la función dice si un producto coincide. Sin nada escrito, todo coincide. */
export function buscador(texto: string): (...campos: (string | null | undefined)[]) => boolean {
  const palabras = limpio(texto).split(/\s+/).filter(Boolean).map(formas);
  return (...campos) => {
    if (palabras.length === 0) return true;
    const t = limpio(campos.filter(Boolean).join(" · "));
    return palabras.every((fs) => fs.some((f) => t.includes(f)));
  };
}
