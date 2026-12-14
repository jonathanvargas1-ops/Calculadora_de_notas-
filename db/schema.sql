-- Calculadora de notas · esquema de la base de datos (PostgreSQL)
-- Se puede correr varias veces: solo crea lo que falta.

CREATE TABLE IF NOT EXISTS usuarios (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  hash_clave    TEXT NOT NULL,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ramos (
  id                 SERIAL PRIMARY KEY,
  usuario_id         INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nombre             TEXT NOT NULL,
  examen_activo      BOOLEAN NOT NULL DEFAULT false,
  examen_eximicion   NUMERIC(2,1) CHECK (examen_eximicion BETWEEN 1.0 AND 7.0),
  examen_ponderacion INTEGER CHECK (examen_ponderacion BETWEEN 0 AND 100),
  examen_nota        NUMERIC(2,1) CHECK (examen_nota BETWEEN 1.0 AND 7.0),
  creado_en          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evaluaciones (
  id          SERIAL PRIMARY KEY,
  ramo_id     INTEGER NOT NULL REFERENCES ramos(id) ON DELETE CASCADE,
  nombre      TEXT NOT NULL,
  ponderacion INTEGER NOT NULL CHECK (ponderacion BETWEEN 0 AND 100),
  orden       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notas (
  id            SERIAL PRIMARY KEY,
  evaluacion_id INTEGER NOT NULL REFERENCES evaluaciones(id) ON DELETE CASCADE,
  valor         NUMERIC(2,1) NOT NULL CHECK (valor BETWEEN 1.0 AND 7.0),
  etiqueta      TEXT            -- ej. "Control 2" (útil para la IA)
);

CREATE TABLE IF NOT EXISTS usos_ia (
  id         SERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo       TEXT NOT NULL CHECK (tipo IN ('programa', 'notas')),
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices para las consultas que filtran por dueño
CREATE INDEX IF NOT EXISTS idx_ramos_usuario ON ramos (usuario_id);
CREATE INDEX IF NOT EXISTS idx_evaluaciones_ramo ON evaluaciones (ramo_id);
CREATE INDEX IF NOT EXISTS idx_notas_evaluacion ON notas (evaluacion_id);
CREATE INDEX IF NOT EXISTS idx_usos_ia_usuario_fecha ON usos_ia (usuario_id, creado_en);

-- Sesiones de login (la usa connect-pg-simple)
CREATE TABLE IF NOT EXISTS sesiones (
  sid    VARCHAR NOT NULL PRIMARY KEY,
  sess   JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sesiones_expire ON sesiones (expire);
