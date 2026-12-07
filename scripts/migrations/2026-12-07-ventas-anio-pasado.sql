-- Venta del año pasado escrita a mano, para comparar las metas (7-dic-2026).
--
-- Pedido de Jahnn: ver cuánto sube cada meta contra el mismo mes del año pasado.
-- Casi siempre esa venta sale de Byte (conciliacionVentas). Esta tabla es solo para
-- los meses que el sistema no tiene: Atelier y Fonavi eran una sola empresa hasta
-- marzo 2026, así que su venta de esos meses es un ESTIMADO por sede a partir de la
-- venta conjunta (la cifra real y el reparto quedan en `nota`).
--
-- Regla: si Byte tiene venta del mes, manda Byte. Esta tabla solo llena el hueco.
-- Aditiva: solo crea la tabla. No cambia ni borra datos.
CREATE TABLE IF NOT EXISTS ventas_anio_pasado_manual (
  business_id     integer       NOT NULL,
  month           text          NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  monto           numeric(12,2) NOT NULL CHECK (monto > 0),
  estimado        boolean       NOT NULL DEFAULT true,
  nota            text,
  actualizado_por text,
  actualizado_el  timestamptz   NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, month)
);
