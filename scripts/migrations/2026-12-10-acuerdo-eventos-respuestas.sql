-- Hilos en los comentarios de Acuerdos y tareas — pedido de Jahnn, 10-dic-2026 (como Slack).
--
-- QUÉ ES: una respuesta es un comentario con `respuesta_a` = el comentario que inicia el hilo. Un solo nivel:
-- responder a una respuesta cuelga del mismo hilo (lo controla el código). Los comentarios de antes quedan
-- como inicio de hilo (respuesta_a vacío). Solo AGREGA una columna vacía: no cambia datos. Idempotente.
-- Respaldo previo: scripts/audit/respaldos/backup-acuerdo-eventos-2026-12-10.json (gitignored).

ALTER TABLE acuerdo_eventos ADD COLUMN IF NOT EXISTS respuesta_a int REFERENCES acuerdo_eventos(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS acuerdo_eventos_respuesta_idx ON acuerdo_eventos (respuesta_a) WHERE respuesta_a IS NOT NULL;
