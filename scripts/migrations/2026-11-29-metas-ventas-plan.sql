-- Meta de ventas del bono PLANIFICADA por sede y mes (29-nov-2026).
--
-- Decisión de Jahnn con sus socias: la meta de ventas del bono es dinámica
-- por mes (hay meses altos y meses bajos). Dirección escribe la meta de cada
-- mes en Grupo → Bonos e Incentivos → «Metas de ventas por mes».
--
-- Regla: si un mes tiene meta planificada, manda esa. Si no, sigue el cálculo
-- automático de siempre (promedio de 3 meses, congelado el primer lunes en
-- incentive_sales_targets).
--
-- Aditiva: solo crea la tabla. No cambia ni borra datos.
CREATE TABLE IF NOT EXISTS incentive_sales_plan (
  business_id     integer       NOT NULL,
  month           text          NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  meta            numeric(12,2) NOT NULL CHECK (meta > 0),
  actualizado_por text,
  actualizado_el  timestamptz   NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, month)
);
