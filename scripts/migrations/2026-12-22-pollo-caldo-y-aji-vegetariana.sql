-- Pollo con caldo de pollo en vez de agua, y Vegetariana con 5 g de ají amarillo para 30 (Jahnn, 22-dic-2026)
-- Pegar en Neon → base de CASH CONTROL (ep-long-glitter). Va DESPUÉS de la 056 de Producción.
-- Las recetas son para 18 empanadas: 5 g para 30 = 3 g para 18 (antes 2 g).
-- El caldo entra a S/ 0.01 el kg: su costo ya está en el pollo sancochado, y Cash Control no acepta precio 0.
BEGIN;

INSERT INTO insumos_precios (fecha, origen, sku, nombre, unidad, precio, archivo, fuente)
SELECT (now() AT TIME ZONE 'America/Lima')::date, 'Atelier', 'SIS-A020', 'Caldo de pollo', 'kg', 0.01, 'Sistema', 'sistema'
WHERE NOT EXISTS (SELECT 1 FROM insumos_precios WHERE sku = 'SIS-A020');

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM insumos_precios WHERE sku = 'SIS-A020' AND nombre <> 'Caldo de pollo') THEN
    RAISE EXCEPTION 'El código SIS-A020 ya es de otro insumo: avísale a Claude antes de seguir.';
  END IF;
END $$;

-- Relleno de Pollo (177): agua → caldo. Relleno Vegetariana (175): ají amarillo 3 g. Vegetariana (176): relleno 1628 g.
UPDATE recetas_sistema r SET actualizado_el = now(), detalle = jsonb_set(r.detalle, '{ingredientes}', (
  SELECT jsonb_agg(CASE
    WHEN r.id = 177 AND e.ing ->> 'ref' = 'OT002' THEN e.ing || '{"ref": "SIS-A020", "nombre": "Caldo de pollo", "unidad": "g", "prod": 378}'::jsonb
    WHEN r.id = 175 AND e.ing ->> 'ref' = 'ES001' THEN e.ing || '{"cantidad": 3}'::jsonb
    WHEN r.id = 176 AND e.ing ->> 'ref' = 'REC:175' THEN e.ing || '{"cantidad": 1628}'::jsonb
    ELSE e.ing END ORDER BY e.pos)
  FROM jsonb_array_elements(r.detalle -> 'ingredientes') WITH ORDINALITY AS e(ing, pos)
))
WHERE r.id IN (175, 176, 177) AND r.business_id = 1;

COMMIT;

-- Verificación: 3 filas (ají amarillo 3, relleno vegetariana 1628, caldo de pollo 31.304)
SELECT id, e ->> 'nombre' AS insumo, e ->> 'cantidad' AS cantidad, e ->> 'prod' AS produccion
FROM recetas_sistema, jsonb_array_elements(detalle -> 'ingredientes') e
WHERE id IN (175, 176, 177) AND e ->> 'ref' IN ('ES001', 'REC:175', 'SIS-A020', 'OT002')
ORDER BY id;
