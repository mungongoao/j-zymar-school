-- Limites diários dos professores: 2h de segunda a sexta e 4h aos sábados e domingos.
-- Corrige o limite de fim de semana sem alterar registos de utilização, autorizações ou funções de pausa.
BEGIN;

CREATE OR REPLACE FUNCTION public.teacher_daily_limit_seconds(_at timestamptz DEFAULT now())
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN extract(isodow FROM (_at AT TIME ZONE 'Africa/Luanda')) IN (6, 7)
      THEN 14400
    ELSE 7200
  END;
$$;

COMMIT;
