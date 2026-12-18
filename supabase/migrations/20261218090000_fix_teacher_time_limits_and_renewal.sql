-- Mantém os limites diários definidos: 2h nos dias úteis e 4h ao fim-de-semana.
-- A renovação adicional continua a ser somada ao limite base do dia.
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
