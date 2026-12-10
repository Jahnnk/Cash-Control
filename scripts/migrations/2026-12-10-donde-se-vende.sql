-- «Dónde se vende» (pedido de Jahnn, 10-dic-2026): mesa y mostrador, o solo mostrador.
-- Una fila por producto de la carta (ref). Sin fila = lo de siempre (con sección → carta de mesa).
CREATE TABLE IF NOT EXISTS donde_se_vende (
  ref text PRIMARY KEY,
  solo_mostrador boolean NOT NULL,
  actualizado_por text,
  actualizado_el timestamptz NOT NULL DEFAULT now()
);
