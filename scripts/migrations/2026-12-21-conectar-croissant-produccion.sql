-- 2026-12-21: Conectar las 5 recetas del croissant con la app de Producción (Jahnn).
-- «Recetas y costos» pasa a ser la ÚNICA fuente: lo que cambies aquí llega solo a Producción.
--   · cada receta guarda el id de su receta en Producción (detalle.produccion)
--   · cada insumo guarda el id de su insumo en Producción (prod)
--   · Croissant Clásico: rendimiento 10 → 8 croissants por masa (lo que sale de verdad)
-- Primero guarda un RESPALDO de las 5 recetas como estaban.
--
-- Pegar en Neon → base de CASH CONTROL (proyecto ep-long-glitter).
BEGIN;

-- 0) Respaldo (para volver atrás: copiar detalle desde esta tabla)
CREATE TABLE IF NOT EXISTS recetas_sistema_respaldo_20261221 AS
SELECT * FROM recetas_sistema WHERE id IN (189, 190, 191, 192, 193);

-- 1) Qué es cada cosa en Producción
WITH receta(rid, prod) AS (
  VALUES (189, 80), (190, 76), (191, 79), (192, 77), (193, 78)
),
insumo(rid, ref, prod) AS (
  VALUES
    -- Masa Croissant
    (189, 'HR010', 372), (189, 'HR009', 161), (189, 'REC:190', 374), (189, 'OT002', 13), (189, 'LC014', 180),
    (189, 'AC005', 198), (189, 'AZ002', 32), (189, 'AZ010', 19), (189, 'ES026', 257), (189, 'OT009', 373),
    -- Levain para Croissant
    (190, 'SUB:masa madre', 6), (190, 'HR010', 372), (190, 'OT002', 13),
    -- Empaste Croissant
    (191, 'AC006', 360), (191, 'HR010', 372),
    -- Glaseado Croissant
    (192, 'HV003', 165), (192, 'LC014', 180),
    -- Croissant Clásico
    (193, 'REC:189', 375), (193, 'REC:191', 376), (193, 'REC:192', 377)
)
UPDATE recetas_sistema rs
SET detalle = jsonb_set(
  rs.detalle || jsonb_build_object('produccion', receta.prod)
             || CASE WHEN rs.id = 193 THEN '{"rendimiento": 8}'::jsonb ELSE '{}'::jsonb END,
  '{ingredientes}',
  (SELECT jsonb_agg(CASE WHEN i.prod IS NULL THEN e ELSE e || jsonb_build_object('prod', i.prod) END ORDER BY o)
   FROM jsonb_array_elements(rs.detalle -> 'ingredientes') WITH ORDINALITY AS x(e, o)
   LEFT JOIN insumo i ON i.rid = rs.id AND i.ref = e ->> 'ref')
)
FROM receta
WHERE rs.id = receta.rid AND rs.business_id = 1;

COMMIT;

-- Verificación: 5 filas; cada una con su id de Producción y TODOS sus insumos con prod (sin_prod = 0);
-- el croissant con rendimiento 8.
SELECT id, nombre, detalle ->> 'produccion' AS produccion, detalle ->> 'rendimiento' AS rendimiento,
       jsonb_array_length(detalle -> 'ingredientes') AS insumos,
       (SELECT count(*) FROM jsonb_array_elements(detalle -> 'ingredientes') e WHERE e ->> 'prod' IS NULL) AS sin_prod
FROM recetas_sistema WHERE id IN (189, 190, 191, 192, 193) ORDER BY id;
