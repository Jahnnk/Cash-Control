-- Objetivos mensuales: meta de EBITDA por sede y mes (7-dic-2026, Sistema de Dirección → Objetivos mensuales).
--
-- Pedido de Jahnn: una escalera de EBITDA que sube mes a mes hasta la meta de fin de año.
-- La escalera se calcula en lib/escalera-ebitda.ts y se guarda aquí; cada mes se puede ajustar a mano.
-- La meta de venta sigue en incentive_sales_plan.
--
-- Aditiva: solo crea la tabla. No cambia ni borra datos.
CREATE TABLE IF NOT EXISTS metas_ebitda (
  business_id     integer      NOT NULL,
  month           text         NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  ebitda_pct      numeric(5,1) NOT NULL CHECK (ebitda_pct BETWEEN -50 AND 80),
  actualizado_por text,
  actualizado_el  timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, month)
);
