-- Deshace 2026-12-28-cotizador-b2b.sql. OJO: borra TODAS las cotizaciones B2B de Atelier guardadas.
-- Las de Fonavi y Centro no se tocan. El correlativo se queda: un numero ya usado no se repite.
DROP TABLE IF EXISTS cotizaciones_b2b;
