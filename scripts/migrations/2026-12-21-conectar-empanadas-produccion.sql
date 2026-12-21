-- 2026-12-21: Empanadas en «Recetas y costos» iguales a Producción, y conectadas (Jahnn).
-- Producción tiene las recetas buenas (corregidas con Luis y el Sheet). Aquí se copian:
--   · Mixta: nuez moscada, orégano y sal del Sheet
--   · Ají de Gallina: pan de merma (100 g) en vez de masa de ciabatta
--   · Lomito: los pesos confirmados por producción (36 g de carne por empanada…)
--   · Vegetariana: sin tomates cherry (su peso pasa a la berenjena) y con queso suizo
--   · Pollo: pollo sancochado + 1 cubito de esencia por kg de relleno (antes era una copia del lomito)
--   · Masa: 79.34 g por empanada (1,428.12 g para 18), como la hoja de Luis
-- Insumos nuevos: «Pan de merma» (S/ 0.01 el kg: ya se cuenta como merma) y «Cubito de esencia de pollo»
-- (S/ 0.01: ponle el precio real en Grupo → Insumos). Cash Control no acepta precio 0.
-- Primero guarda un RESPALDO de las 11 recetas.
--
-- Pegar en Neon → base de CASH CONTROL (proyecto ep-long-glitter).
BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM insumos_precios WHERE sku IN ('SIS-A018', 'SIS-A019')) THEN
    RAISE EXCEPTION 'Ya existe un insumo SIS-A018 o SIS-A019: avísale a Claude antes de seguir.';
  END IF;
END $$;

-- 0) Respaldo
CREATE TABLE recetas_sistema_respaldo_20261221_empanadas AS
SELECT * FROM recetas_sistema WHERE id IN (5, 169, 170, 171, 172, 173, 174, 175, 176, 177, 183);

-- 1) Insumos nuevos
INSERT INTO insumos_precios (fecha, origen, sku, nombre, unidad, precio, archivo, fuente) VALUES
  ((now() AT TIME ZONE 'America/Lima')::date, 'Atelier', 'SIS-A018', 'Pan de merma', 'kg', 0.01, 'Sistema', 'sistema'),
  ((now() AT TIME ZONE 'America/Lima')::date, 'Atelier', 'SIS-A019', 'Cubito de esencia de pollo', 'und', 0.01, 'Sistema', 'sistema');

-- 2) Rellenos y masa (cantidades para 18 empanadas; «prod» = insumo de Producción)
-- Relleno de Empanada Mixta: 8 insumos, 1169.963 g para 18 empanadas
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "LC014", "nombre": "Leche de Vaca", "unidad": "ml", "cantidad": 448.4, "prod": 180}, {"ref": "AC005", "nombre": "Mantequilla sin sal", "unidad": "g", "cantidad": 74.651, "prod": 198}, {"ref": "HR009", "nombre": "Harina Pastelera Nicolini", "unidad": "g", "cantidad": 44.84, "prod": 161}, {"ref": "ES018", "nombre": "Nuez Moscada", "unidad": "g", "cantidad": 1.246, "prod": 215}, {"ref": "ES019", "nombre": "Orégano", "unidad": "g", "cantidad": 1.48, "prod": 217}, {"ref": "ES025", "nombre": "Sal de maras", "unidad": "g", "cantidad": 1.48, "prod": 7}, {"ref": "QS004", "nombre": "Queso tipo Suizo", "unidad": "g", "cantidad": 298.933, "prod": 34}, {"ref": "CA006", "nombre": "Jamón Pizzero Braedt", "unidad": "g", "cantidad": 298.933, "prod": 171}]'::jsonb)
WHERE id = 169 AND business_id = 1;

-- Relleno de Empanada de Ají de Gallina: 12 insumos, 1468.9 g para 18 empanadas
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "CA011", "nombre": "Pechuga de pollo", "unidad": "g", "cantidad": 365.0, "prod": 237}, {"ref": "ES002", "nombre": "Ají Escabeche", "unidad": "g", "cantidad": 115.0, "prod": 65}, {"ref": "FR013", "nombre": "Cebolla morada", "unidad": "g", "cantidad": 117.0, "prod": 122}, {"ref": "ES006", "nombre": "Ajo molido", "unidad": "g", "cantidad": 5.0, "prod": 62}, {"ref": "AC003", "nombre": "Aceite Vegetal", "unidad": "ml", "cantidad": 30.0, "prod": 53}, {"ref": "SIS-A018", "nombre": "Pan de merma", "unidad": "g", "cantidad": 99.9, "prod": 313}, {"ref": "OT006", "nombre": "Galleta de Soda", "unidad": "g", "cantidad": 60.0, "prod": 150}, {"ref": "LC025", "nombre": "Leche Evaporada Nestlé", "unidad": "g", "cantidad": 400.0, "prod": 25}, {"ref": "OT002", "nombre": "Agua", "unidad": "ml", "cantidad": 266.0, "prod": 13}, {"ref": "ES019", "nombre": "Orégano", "unidad": "g", "cantidad": 2.0, "prod": 217}, {"ref": "ES020", "nombre": "Palillo", "unidad": "g", "cantidad": 2.0, "prod": 218}, {"ref": "ES026", "nombre": "Sal marina", "unidad": "g", "cantidad": 7.0, "prod": 257}]'::jsonb)
WHERE id = 171 AND business_id = 1;

-- Relleno de Empanada de Lomito: 8 insumos, 1365.54 g para 18 empanadas
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "CA004", "nombre": "Carne Tapa de Lomo", "unidad": "g", "cantidad": 648.0, "prod": 116}, {"ref": "FR013", "nombre": "Cebolla morada", "unidad": "g", "cantidad": 360.0, "prod": 122}, {"ref": "FR038", "nombre": "Tomates", "unidad": "g", "cantidad": 216.0, "prod": 281}, {"ref": "ES002", "nombre": "Ají Escabeche", "unidad": "g", "cantidad": 18.0, "prod": 65}, {"ref": "SL013", "nombre": "Salsa de Ostión", "unidad": "ml", "cantidad": 48.0, "prod": 259}, {"ref": "SL014", "nombre": "Sillao", "unidad": "ml", "cantidad": 54.0, "prod": 264}, {"ref": "SL010", "nombre": "Mostaza", "unidad": "ml", "cantidad": 12.0, "prod": 213}, {"ref": "ES004", "nombre": "AJI-NO-MOTO", "unidad": "g", "cantidad": 9.54, "prod": 60}]'::jsonb)
WHERE id = 173 AND business_id = 1;

-- Relleno de Empanada Vegetariana: 12 insumos, 1627.0 g para 18 empanadas
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "FR014", "nombre": "Champiñones", "unidad": "g", "cantidad": 270.0, "prod": 124}, {"ref": "FR007", "nombre": "Berenjena Morada", "unidad": "g", "cantidad": 669.0, "prod": 84}, {"ref": "FR015", "nombre": "Espinaca", "unidad": "g", "cantidad": 221.0, "prod": 143}, {"ref": "FR013", "nombre": "Cebolla morada", "unidad": "g", "cantidad": 149.0, "prod": 122}, {"ref": "ES006", "nombre": "Ajo molido", "unidad": "g", "cantidad": 23.0, "prod": 62}, {"ref": "ES001", "nombre": "Ají amarillo (en polvo)", "unidad": "g", "cantidad": 2.0, "prod": 64}, {"ref": "AC003", "nombre": "Aceite Vegetal", "unidad": "ml", "cantidad": 41.0, "prod": 53}, {"ref": "SL010", "nombre": "Mostaza", "unidad": "ml", "cantidad": 90.0, "prod": 213}, {"ref": "ES019", "nombre": "Orégano", "unidad": "g", "cantidad": 3.0, "prod": 217}, {"ref": "QS004", "nombre": "Queso tipo Suizo", "unidad": "g", "cantidad": 149.0, "prod": 34}, {"ref": "ES026", "nombre": "Sal marina", "unidad": "g", "cantidad": 6.0, "prod": 257}, {"ref": "ES022", "nombre": "Pimienta en Grano", "unidad": "g", "cantidad": 4.0, "prod": 242}]'::jsonb)
WHERE id = 175 AND business_id = 1;

-- Relleno de Empanada de Pollo: 8 insumos, 1152.972 g para 18 empanadas
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "SUB:pollo sancochado", "nombre": "Pollo sancochado", "unidad": "g", "cantidad": 558.94, "prod": 339}, {"ref": "FR013", "nombre": "Cebolla morada", "unidad": "g", "cantidad": 316.8, "prod": 122}, {"ref": "FR038", "nombre": "Tomates", "unidad": "g", "cantidad": 186.26, "prod": 281}, {"ref": "ES002", "nombre": "Ají Escabeche", "unidad": "g", "cantidad": 15.653, "prod": 65}, {"ref": "OT002", "nombre": "Agua", "unidad": "ml", "cantidad": 31.304, "prod": 13}, {"ref": "SL010", "nombre": "Mostaza", "unidad": "ml", "cantidad": 34.515, "prod": 213}, {"ref": "ES004", "nombre": "AJI-NO-MOTO", "unidad": "g", "cantidad": 8.348, "prod": 60}, {"ref": "SIS-A019", "nombre": "Cubito de esencia de pollo", "unidad": "und", "cantidad": 1.152, "prod": 371}]'::jsonb)
WHERE id = 177 AND business_id = 1;

-- Masa de Empanada → receta 13 de Producción (1428.12 g para 18 empanadas)
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "HR009", "nombre": "Harina Pastelera Nicolini", "unidad": "g", "cantidad": 736.38, "prod": 161}, {"ref": "AC005", "nombre": "Mantequilla sin sal", "unidad": "g", "cantidad": 327.24, "prod": 198}, {"ref": "OT002", "nombre": "Agua", "unidad": "ml", "cantidad": 168.3, "prod": 13}, {"ref": "SUB:masa madre", "nombre": "Masa Madre", "unidad": "g", "cantidad": 81.72, "prod": 6}, {"ref": "ES025", "nombre": "Sal de maras", "unidad": "g", "cantidad": 16.38, "prod": 7}, {"ref": "AZ002", "nombre": "Azúcar blanca", "unidad": "g", "cantidad": 98.1, "prod": 32}]'::jsonb) || '{"produccion": 13}'::jsonb
WHERE id = 183 AND business_id = 1;

-- Empanada (REC:170) → receta 38 de Producción: masa 79.34 g + relleno, por empanada
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "SUB:masa de empanada yayi''s", "nombre": "Masa de Empanada Yayi''s", "unidad": "g", "cantidad": 1428.12, "prod": 312}, {"ref": "REC:169", "nombre": "Relleno de Empanada Mixta", "unidad": "g", "cantidad": 1169.963}]'::jsonb) || '{"produccion": 38, "rendimiento": 18}'::jsonb
WHERE id = 170 AND business_id = 1;

-- Empanada (REC:172) → receta 39 de Producción: masa 79.34 g + relleno, por empanada
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "SUB:masa de empanada yayi''s", "nombre": "Masa de Empanada Yayi''s", "unidad": "g", "cantidad": 1428.12, "prod": 312}, {"ref": "REC:171", "nombre": "Relleno de Empanada de Ají de Gallina", "unidad": "g", "cantidad": 1468.9}]'::jsonb) || '{"produccion": 39, "rendimiento": 18}'::jsonb
WHERE id = 172 AND business_id = 1;

-- Empanada (REC:174) → receta 40 de Producción: masa 79.34 g + relleno, por empanada
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "SUB:masa de empanada yayi''s", "nombre": "Masa de Empanada Yayi''s", "unidad": "g", "cantidad": 1428.12, "prod": 312}, {"ref": "REC:173", "nombre": "Relleno de Empanada de Lomito", "unidad": "g", "cantidad": 1365.54}]'::jsonb) || '{"produccion": 40, "rendimiento": 18}'::jsonb
WHERE id = 174 AND business_id = 1;

-- Empanada (REC:176) → receta 41 de Producción: masa 79.34 g + relleno, por empanada
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "SUB:masa de empanada yayi''s", "nombre": "Masa de Empanada Yayi''s", "unidad": "g", "cantidad": 1428.12, "prod": 312}, {"ref": "REC:175", "nombre": "Relleno de Empanada Vegetariana", "unidad": "g", "cantidad": 1627.0}]'::jsonb) || '{"produccion": 41, "rendimiento": 18}'::jsonb
WHERE id = 176 AND business_id = 1;

-- Empanada (REC:5) → receta 75 de Producción: masa 79.34 g + relleno, por empanada
UPDATE recetas_sistema SET detalle = jsonb_set(detalle, '{ingredientes}', '[{"ref": "SUB:masa de empanada yayi''s", "nombre": "Masa de Empanada Yayi''s", "unidad": "g", "cantidad": 1428.12, "prod": 312}, {"ref": "REC:177", "nombre": "Relleno de Empanada de Pollo", "unidad": "g", "cantidad": 1152.972}]'::jsonb) || '{"produccion": 75, "rendimiento": 18}'::jsonb
WHERE id = 5 AND business_id = 1;


COMMIT;

-- Verificación: 11 filas. Las 5 empanadas y la masa con su id de Producción; sin_prod = 0 en los rellenos y la masa
-- (en las empanadas sale 1: el relleno, que se abre en sus insumos).
SELECT id, nombre, detalle ->> 'produccion' AS produccion, jsonb_array_length(detalle -> 'ingredientes') AS insumos,
       (SELECT count(*) FROM jsonb_array_elements(detalle -> 'ingredientes') e WHERE e ->> 'prod' IS NULL) AS sin_prod
FROM recetas_sistema WHERE id IN (5, 169, 170, 171, 172, 173, 174, 175, 176, 177, 183) ORDER BY id;
