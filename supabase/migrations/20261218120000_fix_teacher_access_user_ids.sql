BEGIN;

-- Corrige registos de autorização em falta, apenas para utilizadores que
-- existem realmente em profiles e têm o papel Professor.
INSERT INTO public.teacher_access_control(user_id)
SELECT DISTINCT ur.user_id
FROM public.user_roles ur
JOIN public.profiles p ON p.id = ur.user_id
WHERE ur.role = 'professor'
  AND NOT public.has_role(ur.user_id, 'coordenador')
ON CONFLICT (user_id) DO NOTHING;

-- Credenciar/revogar todos: ignora registos órfãos de user_roles que não
-- tenham perfil correspondente, evitando a violação da chave estrangeira.
CREATE OR REPLACE FUNCTION public.set_all_teachers_access(_enabled boolean)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Só o ADM pode gerir a autorização dos Professores.';
  END IF;

  INSERT INTO public.teacher_access_control(user_id, enabled, updated_at, updated_by)
  SELECT DISTINCT ur.user_id, _enabled, now(), auth.uid()
  FROM public.user_roles ur
  JOIN public.profiles p ON p.id = ur.user_id
  WHERE ur.role = 'professor'
    AND NOT public.has_role(ur.user_id, 'coordenador')
  ON CONFLICT (user_id) DO UPDATE
    SET enabled = EXCLUDED.enabled,
        updated_at = now(),
        updated_by = auth.uid();

  GET DIAGNOSTICS n = ROW_COUNT;

  IF NOT _enabled THEN
    UPDATE public.teacher_daily_usage x
    SET session_active = false,
        last_heartbeat_at = NULL,
        updated_at = now()
    WHERE x.usage_date = (now() AT TIME ZONE 'Africa/Luanda')::date
      AND EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.profiles p ON p.id = ur.user_id
        WHERE ur.user_id = x.user_id
          AND ur.role = 'professor'
          AND NOT public.has_role(ur.user_id, 'coordenador')
      );
  END IF;

  RETURN n;
END;
$$;

-- Renovação: confirma primeiro a existência do perfil e cria o registo
-- de autorização em falta com o mesmo padrão de credenciamento inicial.
CREATE OR REPLACE FUNCTION public.renew_teacher_daily_time(_uid uuid, _seconds integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d date := (now() AT TIME ZONE 'Africa/Luanda')::date;
  a public.teacher_access_control%ROWTYPE;
  new_extra integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Só o ADM pode renovar o tempo dos Professores.';
  END IF;

  IF _seconds IS NULL OR _seconds NOT IN (3600, 7200, 10800, 14400) THEN
    RAISE EXCEPTION 'Seleccione uma renovação válida: 1, 2, 3 ou 4 horas.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid) THEN
    RAISE EXCEPTION 'O perfil deste Professor não existe.';
  END IF;

  IF NOT public.has_role(_uid, 'professor')
     OR public.has_role(_uid, 'coordenador') THEN
    RAISE EXCEPTION 'Utilizador não é um Professor elegível.';
  END IF;

  INSERT INTO public.teacher_access_control(user_id)
  VALUES (_uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT *
  INTO a
  FROM public.teacher_access_control
  WHERE user_id = _uid
  FOR UPDATE;

  IF NOT FOUND OR NOT a.enabled THEN
    RAISE EXCEPTION 'O acesso deste Professor está revogado. Credencie-o primeiro.';
  END IF;

  IF NOT (
    extract(isodow FROM now() AT TIME ZONE 'Africa/Luanda')::smallint
    = ANY(a.allowed_weekdays)
  ) THEN
    RAISE EXCEPTION 'Hoje não é um dia autorizado para este Professor.';
  END IF;

  INSERT INTO public.teacher_daily_usage(user_id, usage_date)
  VALUES (_uid, d)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  UPDATE public.teacher_daily_usage
  SET extra_seconds = extra_seconds + _seconds,
      updated_at = now()
  WHERE user_id = _uid
    AND usage_date = d
  RETURNING extra_seconds INTO new_extra;

  RETURN new_extra;
END;
$$;

REVOKE ALL ON FUNCTION public.set_all_teachers_access(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_all_teachers_access(boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.renew_teacher_daily_time(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.renew_teacher_daily_time(uuid, integer) TO authenticated;

COMMIT;
