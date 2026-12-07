-- Plan del mes fijado con las palancas (7-dic-2026, Sistema de Dirección → Plan del mes).
--
-- Pedido de Jahnn: fijar mes a mes cuánto vender y cuánto gastar para subir X puntos de EBITDA,
-- y al cerrar el mes ver el plan contra el real. Una fila por sede y mes: la foto de las palancas
-- al fijar el plan. La meta de venta sigue viviendo en incentive_sales_plan y los costos por
-- categoría en presupuesto_linea (borrador): esta tabla guarda la meta de EBITDA y la foto.
--
-- Aditiva: solo crea la tabla. No cambia ni borra datos.
CREATE TABLE IF NOT EXISTS plan_mes (
  business_id     integer       NOT NULL,
  month           text          NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  ventas          numeric(12,2) NOT NULL CHECK (ventas >= 0),
  variable_pct    numeric(5,2)  NOT NULL,
  planilla        numeric(12,2) NOT NULL,
  otros_fijos     numeric(12,2) NOT NULL,
  ebitda_meta_pct numeric(5,2)  NOT NULL,
  ebitda_hoy_pct  numeric(5,2),
  puntos          numeric(5,2),
  base_meses      text,
  actualizado_por text,
  actualizado_el  timestamptz   NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, month)
);
