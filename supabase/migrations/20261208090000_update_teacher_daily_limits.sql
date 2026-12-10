-- Atualiza os limites diários de utilização dos professores sem alterar os registos existentes.
-- Dias úteis: 120 minutos. Fins de semana: 240 minutos.
-- As funções de status, heartbeat e bloqueio já consultam esta função central.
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
