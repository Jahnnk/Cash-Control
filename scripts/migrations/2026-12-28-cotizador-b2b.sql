-- ============================================================
-- Cotizador B2B de Atelier (pedido de Jahnn, 28-dic-2026)
-- ============================================================
-- QUE HACE: crea 1 tabla NUEVA, cotizaciones_b2b (pedidos y listas de precios para clientes B2B).
-- QUE NO HACE: no cambia ni borra ninguna tabla que ya existe. El correlativo COT-ATE-2026-001 usa
--   cotizaciones_numeracion, que ya esta creada (2026-12-27-cotizador-grupos.sql).
-- Se puede correr dos veces sin dano.
-- Para deshacerlo: 2026-12-28-cotizador-b2b-deshacer.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS cotizaciones_b2b (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero           text NOT NULL UNIQUE,
  tipo             text NOT NULL CHECK (tipo IN ('pedido', 'lista')),
  cliente          text NOT NULL,
  ruc              text,
  contacto         text,
  entrega          date,
  lugar            text,

  -- [{ ref, nombre, lista, precio, cantidad }] congelado al guardar. SIN costos.
  lineas           jsonb NOT NULL,
  total            numeric(12,2),
  tasa             numeric(6,4),
  -- SOLO DIRECCION: costo por producto. El servidor nunca lo entrega al administrador.
  costos           jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- «Vencida» no se guarda: es una enviada cuya vigencia ya paso.
  estado           text NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'por_aprobar', 'enviada', 'aceptada', 'rechazada')),
  aprobacion       text CHECK (aprobacion IN ('aprobada', 'no_aprobada')),
  solicitud_nota   text,
  respuesta_nota   text,
  aprobacion_por   text,
  aprobacion_en    timestamptz,

  emitida_el       date NOT NULL,
  valida_hasta     date NOT NULL,
  condiciones      jsonb NOT NULL DEFAULT '[]'::jsonb,
  version          integer NOT NULL DEFAULT 1,
  creado_por       text NOT NULL,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_por  text NOT NULL,
  actualizado_en   timestamptz NOT NULL DEFAULT now(),

  -- Un pedido siempre tiene entrega, total e impuesto; una lista, ninguno.
  CHECK ((tipo = 'pedido') = (entrega IS NOT NULL AND total IS NOT NULL AND tasa IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS cotizaciones_b2b_creado_idx ON cotizaciones_b2b (creado_en DESC);
