-- Precio interno (Atelier → cafeterías) de lo que Atelier vende a Fonavi y Centro sin estar en la carta: frostings en
-- manga, mermeladas, bases, sub-recetas (28-nov-2026). Lo que está en la carta sigue guardando su precio interno en
-- carta_sistema. Aditiva: solo crea la tabla.
CREATE TABLE IF NOT EXISTS precios_internos (
  ref             text        PRIMARY KEY,
  precio          numeric     NOT NULL CHECK (precio > 0),
  actualizado_por text,
  actualizado_el  timestamptz NOT NULL DEFAULT now()
);
