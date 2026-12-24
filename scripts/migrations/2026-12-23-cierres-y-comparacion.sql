-- Metas contra los mismos días del año pasado (23-dic-2026, pedido de Jahnn).
--
-- 1) cierres_sede: días en que una sede no atiende (vacaciones). Objetivos mensuales quita esos
--    mismos días de la venta del año pasado para comparar la meta. No cambia metas ni bonos.
-- 2) ventas_sin_comparacion: meses del año pasado cuya venta por sede es un reparto, no una cifra
--    real. La tarjeta muestra «Sin comparación directa».
--
-- Solo agrega: dos tablas nuevas y cinco filas. No borra ni modifica datos. Se puede correr dos veces.

BEGIN;

CREATE TABLE IF NOT EXISTS cierres_sede (
  business_id integer     NOT NULL,
  desde       date        NOT NULL,
  hasta       date        NOT NULL,
  motivo      text        NOT NULL CHECK (length(btrim(motivo)) > 0),
  creado_en   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, desde),
  CHECK (hasta >= desde)
);

CREATE TABLE IF NOT EXISTS ventas_sin_comparacion (
  business_id integer     NOT NULL,
  mes_desde   text        NOT NULL CHECK (mes_desde ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  mes_hasta   text        NOT NULL CHECK (mes_hasta ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  motivo      text        NOT NULL CHECK (length(btrim(motivo)) > 0),
  creado_en   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, mes_desde),
  CHECK (mes_hasta >= mes_desde)
);

-- 1 = Atelier, 2 = Fonavi, 3 = Centro
INSERT INTO cierres_sede (business_id, desde, hasta, motivo) VALUES
  (1, '2027-01-01', '2027-01-07', 'vacaciones'),
  (2, '2027-01-01', '2027-01-07', 'vacaciones'),
  (3, '2027-01-01', '2027-01-07', 'vacaciones')
ON CONFLICT (business_id, desde) DO NOTHING;

-- Los meses son los de la venta del año pasado (2026), no los de la meta.
INSERT INTO ventas_sin_comparacion (business_id, mes_desde, mes_hasta, motivo) VALUES
  (1, '2026-01', '2026-03', 'Hasta el 15 de marzo de 2026, Atelier y Fonavi facturaban juntas.'),
  (2, '2026-01', '2026-03', 'Hasta el 15 de marzo de 2026, Atelier y Fonavi facturaban juntas.')
ON CONFLICT (business_id, mes_desde) DO NOTHING;

COMMIT;
