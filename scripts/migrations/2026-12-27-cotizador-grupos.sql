-- ============================================================
-- Cotizador de grupos (pedido de Jahnn, 27-dic-2026)
-- ============================================================
-- QUE HACE: crea 5 tablas NUEVAS y siembra la configuracion inicial.
--   tasas_impuesto           la tasa de impuesto con su fecha de vigencia (unico lugar del sistema)
--   cotizador_config         descuentos por tamano, margen minimo, vigencia, condiciones y atajos
--   cotizador_plantillas     combos guardados para volver a usarlos
--   cotizaciones             cada cotizacion con sus precios y costos congelados
--   cotizaciones_numeracion  el correlativo por sede y ano (COT-FON-2027-001)
-- QUE NO HACE: no cambia ni borra ninguna tabla que ya existe.
-- Se puede correr dos veces sin dano: no pisa lo que ya este guardado.
-- Para deshacerlo: 2026-12-27-cotizador-grupos-deshacer.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS tasas_impuesto (
  desde            date PRIMARY KEY,
  tasa             numeric(6,4) NOT NULL CHECK (tasa >= 0 AND tasa < 0.5),
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  actualizado_por  text
);

INSERT INTO tasas_impuesto (desde, tasa, actualizado_por) VALUES
  ('2026-01-01', 0.1050, 'Inicial'),
  ('2027-01-01', 0.1500, 'Inicial')
ON CONFLICT (desde) DO NOTHING;

CREATE TABLE IF NOT EXISTS cotizador_config (
  id               integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  valor            jsonb NOT NULL,
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  actualizado_por  text
);

INSERT INTO cotizador_config (id, valor, actualizado_por) VALUES (1, '{
  "tramos": [{"desde": 1, "descuento": 0}, {"desde": 10, "descuento": 10}, {"desde": 20, "descuento": 15}, {"desde": 31, "descuento": 20}],
  "margenMinimo": 40,
  "vigenciaDias": 7,
  "condiciones": "La cantidad de personas y las opciones elegidas se confirman antes del evento.",
  "adelanto": "",
  "cancelacion": "",
  "atajos": [
    {"nombre": "Jugos", "texto": "jugo", "refs": ["CF-119", "CF-023", "CF-026", "MN-071", "MN-069", "CF-025"]},
    {"nombre": "Cafés simples", "texto": "café (pasado o americano)", "refs": ["CF-030", "CF-027"]},
    {"nombre": "Infusiones", "texto": "infusión", "refs": ["CF-044", "CF-045", "CF-046", "CF-047", "CF-048", "CF-049"]}
  ]
}'::jsonb, 'Inicial')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS cotizador_plantillas (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Vacio = la guardo la direccion para las dos sedes.
  business_id  integer REFERENCES businesses(id),
  nombre       text NOT NULL,
  -- [{ "nombre": "Bebida", "unidades": 1, "refs": ["CF-030"] }] sin precios: siempre salen de la carta.
  partes       jsonb NOT NULL,
  activa       boolean NOT NULL DEFAULT true,
  creado_por   text NOT NULL,
  creado_en    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cotizaciones_numeracion (
  business_id  integer NOT NULL REFERENCES businesses(id),
  anio         integer NOT NULL,
  ultimo       integer NOT NULL,
  PRIMARY KEY (business_id, anio)
);

CREATE TABLE IF NOT EXISTS cotizaciones (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero           text NOT NULL UNIQUE,
  business_id      integer NOT NULL REFERENCES businesses(id),
  cliente          text NOT NULL,
  contacto         text,
  fecha_evento     date NOT NULL,
  hora             text,
  personas         integer NOT NULL CHECK (personas > 0),

  -- Lo publico del combo, congelado al guardar: nombres, opciones y precios de carta. SIN costos.
  partes           jsonb NOT NULL,
  regular_min      numeric(10,2) NOT NULL,
  regular_max      numeric(10,2) NOT NULL,
  descuento_max    numeric(5,2) NOT NULL,
  descuento_texto  text NOT NULL,
  sugerido         numeric(10,2) NOT NULL,
  -- Vacio = a un producto le falta el costo.
  minimo           numeric(10,2),
  precio           numeric(10,2) NOT NULL CHECK (precio > 0),
  total            numeric(12,2) NOT NULL,
  tasa             numeric(6,4) NOT NULL,
  avisos           jsonb NOT NULL DEFAULT '[]'::jsonb,

  -- SOLO DIRECCION: costos, margen y ganancia. El servidor nunca lo entrega a una administradora.
  interno          jsonb NOT NULL,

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

  -- Al aceptar: cuantas personas eligen cada opcion, una entrada por parte.
  elecciones       jsonb,

  -- Sube con cada cambio: si dos personas la tocan a la vez, la segunda recibe un aviso.
  version          integer NOT NULL DEFAULT 1,
  creado_por       text NOT NULL,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_por  text NOT NULL,
  actualizado_en   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cotizaciones_sede_idx ON cotizaciones (business_id, creado_en DESC);
