-- Hasta dónde llega la venta de un producto o sub-receta de Atelier (29-nov-2026, pedido de Jahnn):
-- las cafeterías siempre; público final y clientes B2B solo si se marca. Sin fila = el sistema lo adivina
-- (público si tiene precio de carta, B2B si tiene precio B2B real).
-- ref = la misma clave que precios_internos (la receta del Excel que reemplaza, o REC:n).
CREATE TABLE IF NOT EXISTS alcance_venta (
  ref text PRIMARY KEY,
  publico boolean NOT NULL,
  b2b boolean NOT NULL,
  actualizado_por text,
  actualizado_el timestamptz NOT NULL DEFAULT now()
);
