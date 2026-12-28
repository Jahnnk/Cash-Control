-- ============================================================
-- DESHACER el Cotizador de grupos (27-dic-2026)
-- ============================================================
-- CUIDADO: borra TODAS las cotizaciones, plantillas y la configuracion guardadas, sin vuelta atras.
-- Antes de pegarlo, crea un snapshot (copia de seguridad) en la consola de Neon.
-- No toca ninguna otra tabla: carta, recetas, insumos, metas y ventas quedan igual.
-- OJO con tasas_impuesto: si otra pantalla ya usa la tasa de impuesto, borra esa linea antes de pegar.
-- ============================================================

DROP TABLE IF EXISTS cotizaciones;
DROP TABLE IF EXISTS cotizaciones_numeracion;
DROP TABLE IF EXISTS cotizador_plantillas;
DROP TABLE IF EXISTS cotizador_config;
DROP TABLE IF EXISTS tasas_impuesto;
