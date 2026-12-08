-- Objetivos mensuales: meta de margen bruto por sede y mes (8-dic-2026).
--
-- Margen bruto = (venta − costos) / venta. La meta vive junto a la de EBITDA del mismo mes.
-- La utilidad neta NO se guarda: es la meta de EBITDA menos los impuestos de la sede (se calcula).
--
-- Aditiva: solo agrega una columna opcional. No cambia ni borra datos.
ALTER TABLE metas_ebitda
  ADD COLUMN IF NOT EXISTS margen_bruto_pct numeric(5,1) CHECK (margen_bruto_pct BETWEEN -50 AND 95);
