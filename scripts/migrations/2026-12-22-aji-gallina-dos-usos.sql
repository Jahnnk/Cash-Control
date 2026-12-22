-- Relleno de Ají de Gallina: ajo y aceite separados en sartén y olla (Jahnn, 22-dic-2026)
-- Pegar en Neon → base de CASH CONTROL (ep-long-glitter).
-- Para 50 empanadas: ajo 2.5 cdtas (sartén) + 2 cdtas (olla); aceite 33 g (sartén) + 49 g (olla).
-- La receta es para 18 empanadas. El ajo sigue pesando 5 g; 1 cucharadita = 3.0864 g.
BEGIN;

UPDATE recetas_sistema r SET actualizado_el = now(), detalle = jsonb_set(r.detalle, '{ingredientes}', (
  SELECT jsonb_agg(n.fila ORDER BY e.pos, n.sub)
  FROM jsonb_array_elements(r.detalle -> 'ingredientes') WITH ORDINALITY AS e(ing, pos)
  CROSS JOIN LATERAL (
    SELECT e.ing AS fila, 1 AS sub WHERE COALESCE((e.ing ->> 'prod')::int, 0) NOT IN (62, 53)
    UNION ALL
    SELECT e.ing || v.cambio, v.sub
    FROM (VALUES
      (62, 1, '{"cantidad": 2.7778, "uso": "sartén", "cdta": 3.0864}'::jsonb),
      (62, 2, '{"cantidad": 2.2222, "uso": "olla", "cdta": 3.0864}'::jsonb),
      (53, 1, '{"cantidad": 11.88, "uso": "sofreír en sartén"}'::jsonb),
      (53, 2, '{"cantidad": 17.64, "uso": "sofreír en olla"}'::jsonb)
    ) AS v(prod, sub, cambio)
    WHERE v.prod = (e.ing ->> 'prod')::int
  ) AS n
))
WHERE r.id = 171 AND r.business_id = 1
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.detalle -> 'ingredientes') x WHERE x ? 'uso');

-- La empanada lleva el relleno entero: 1468.42 g (antes 1468.9, por el aceite: 29.52 en vez de 30)
UPDATE recetas_sistema r SET actualizado_el = now(), detalle = jsonb_set(r.detalle, '{ingredientes}', (
  SELECT jsonb_agg(CASE WHEN e.ing ->> 'ref' = 'REC:171' THEN e.ing || '{"cantidad": 1468.42}'::jsonb ELSE e.ing END ORDER BY e.pos)
  FROM jsonb_array_elements(r.detalle -> 'ingredientes') WITH ORDINALITY AS e(ing, pos)
))
WHERE r.id = 172 AND r.business_id = 1;

COMMIT;

-- Verificación: 4 filas (ajo sartén y olla, aceite sartén y olla)
SELECT e ->> 'nombre' AS insumo, e ->> 'uso' AS uso, e ->> 'cantidad' AS cantidad, e ->> 'cdta' AS g_por_cdta
FROM recetas_sistema, jsonb_array_elements(detalle -> 'ingredientes') e
WHERE id = 171 AND e ? 'uso';
