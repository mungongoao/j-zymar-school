-- Autorização offline por reserva integral do saldo diário.
-- O servidor desconta a reserva no momento da emissão; a sincronização usa
-- uma janela curta e única, mantendo RLS e as permissões de lançamento.
BEGIN;

-- Limite base acordado: 4 horas em todos os dias. Renovações ADM existentes
-- continuam a ser somadas através de extra_seconds.
CREATE OR REPLACE FUNCTION public.teacher_daily_limit_seconds(_at timestamptz DEFAULT now())
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT 14400;
$$;

CREATE TABLE IF NOT EXISTS public.teacher_offline_leases (
  lease_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  usage_date date NOT NULL,
  reserved_seconds integer NOT NULL CHECK (reserved_seconds > 0),
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued', 'syncing', 'consumed', 'revoked')),
  sync_deadline_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS teacher_offline_leases_user_day_idx
  ON public.teacher_offline_leases(user_id, usage_date, status);

-- Uma revogação administrativa invalida imediatamente reservas ainda abertas.
CREATE OR REPLACE FUNCTION public.revoke_teacher_offline_leases_on_access_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $
BEGIN
  IF NOT NEW.enabled THEN
    UPDATE public.teacher_offline_leases
    SET status = 'revoked', sync_deadline_at = NULL
    WHERE user_id = NEW.user_id
      AND status IN ('issued', 'syncing');
  END IF;
  RETURN NEW;
END;
$;

DROP TRIGGER IF EXISTS revoke_offline_leases_after_access_insert ON public.teacher_access_control;
CREATE TRIGGER revoke_offline_leases_after_access_insert
AFTER INSERT ON public.teacher_access_control
FOR EACH ROW
WHEN (NEW.enabled = false)
EXECUTE FUNCTION public.revoke_teacher_offline_leases_on_access_change();

DROP TRIGGER IF EXISTS revoke_offline_leases_after_access_update ON public.teacher_access_control;
CREATE TRIGGER revoke_offline_leases_after_access_update
AFTER UPDATE OF enabled ON public.teacher_access_control
FOR EACH ROW
WHEN (NEW.enabled = false)
EXECUTE FUNCTION public.revoke_teacher_offline_leases_on_access_change();

ALTER TABLE public.teacher_offline_leases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teacher_offline_leases FROM anon, authenticated;
GRANT ALL ON public.teacher_offline_leases TO service_role;


-- A pausa também respeita o saldo adicional atribuído pelo ADM.
CREATE OR REPLACE FUNCTION public.teacher_usage_pause()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $
DECLARE
  v_user uuid := auth.uid();
  v_day date := (now() AT TIME ZONE 'Africa/Luanda')::date;
  v_usage public.teacher_daily_usage%ROWTYPE;
  v_elapsed integer := 0;
  v_limit integer;
BEGIN
  IF v_user IS NULL THEN RETURN; END IF;

  SELECT * INTO v_usage
  FROM public.teacher_daily_usage
  WHERE user_id = v_user AND usage_date = v_day
  FOR UPDATE;

  IF NOT FOUND OR NOT v_usage.session_active THEN RETURN; END IF;

  v_limit := public.teacher_daily_limit_seconds(now()) + coalesce(v_usage.extra_seconds, 0);
  IF v_usage.last_heartbeat_at IS NOT NULL
     AND now() - v_usage.last_heartbeat_at <= interval '45 seconds' THEN
    v_elapsed := greatest(0, floor(extract(epoch FROM now() - v_usage.last_heartbeat_at))::integer);
  END IF;

  UPDATE public.teacher_daily_usage
  SET used_seconds = least(v_limit, used_seconds + v_elapsed),
      session_active = false,
      last_heartbeat_at = NULL,
      updated_at = now()
  WHERE user_id = v_user AND usage_date = v_day;
END;
$;

-- Emite um bloco de até 1 hora. O bloco é descontado integralmente, mesmo
-- que o Professor regresse antes; um novo bloco exige fechar/sincronizar o anterior.
CREATE OR REPLACE FUNCTION public.teacher_usage_reserve_offline()
RETURNS TABLE(lease_id uuid, reserved_seconds integer, issued_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_day date := (now() AT TIME ZONE 'Africa/Luanda')::date;
  v_access public.teacher_access_control%ROWTYPE;
  v_usage public.teacher_daily_usage%ROWTYPE;
  v_limit integer;
  v_remaining integer;
  v_reserved integer;
  v_existing public.teacher_offline_leases%ROWTYPE;
  v_expiry timestamptz := ((v_day + 1)::timestamp AT TIME ZONE 'Africa/Luanda') - interval '1 second';
BEGIN
  IF v_user IS NULL OR NOT public.has_role(v_user, 'professor')
     OR public.is_staff(v_user) OR public.is_coordinator(v_user) THEN
    RAISE EXCEPTION 'A autorização offline está disponível apenas para Professores elegíveis.';
  END IF;

  -- Fecha a sessão online e contabiliza o último intervalo validado pelo servidor.
  PERFORM public.teacher_usage_pause();

  SELECT * INTO v_access
  FROM public.teacher_access_control
  WHERE user_id = v_user
  FOR UPDATE;

  IF NOT FOUND OR NOT v_access.enabled THEN
    RAISE EXCEPTION 'Acesso não credenciado. Contacte o ADM.';
  END IF;

  IF NOT (extract(isodow FROM now() AT TIME ZONE 'Africa/Luanda')::smallint = ANY(v_access.allowed_weekdays)) THEN
    RAISE EXCEPTION 'Hoje não é um dia autorizado para trabalhar.';
  END IF;

  -- Se já existe uma reserva emitida, devolve a mesma. Não cria saldo duplicado.
  SELECT * INTO v_existing
  FROM public.teacher_offline_leases
  WHERE user_id = v_user
    AND usage_date = v_day
    AND status IN ('issued', 'syncing')
    AND expires_at > now()
  ORDER BY issued_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    lease_id := v_existing.lease_id;
    reserved_seconds := v_existing.reserved_seconds;
    issued_at := v_existing.issued_at;
    expires_at := v_existing.expires_at;
    RETURN NEXT;
    RETURN;
  END IF;

  INSERT INTO public.teacher_daily_usage(user_id, usage_date)
  VALUES (v_user, v_day)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  SELECT * INTO v_usage
  FROM public.teacher_daily_usage
  WHERE user_id = v_user AND usage_date = v_day
  FOR UPDATE;

  v_limit := public.teacher_daily_limit_seconds(now()) + coalesce(v_usage.extra_seconds, 0);
  v_remaining := greatest(0, v_limit - v_usage.used_seconds);

  IF v_remaining <= 0 THEN
    RAISE EXCEPTION 'Não há saldo diário disponível para reservar.';
  END IF;

  -- Reserva até 60 minutos e desconta o bloco completo no servidor.
  v_reserved := least(3600, v_remaining);
  UPDATE public.teacher_daily_usage
  SET used_seconds = used_seconds + v_reserved,
      session_active = false,
      last_heartbeat_at = NULL,
      updated_at = now()
  WHERE user_id = v_user AND usage_date = v_day;

  INSERT INTO public.teacher_offline_leases AS new_lease(user_id, usage_date, reserved_seconds, expires_at)
  VALUES (v_user, v_day, v_reserved, v_expiry)
  RETURNING new_lease.lease_id, new_lease.reserved_seconds, new_lease.issued_at, new_lease.expires_at
  INTO lease_id, reserved_seconds, issued_at, expires_at;

  RETURN NEXT;
END;
$$;

-- Abre uma janela temporária de sincronização para a reserva já paga.
CREATE OR REPLACE FUNCTION public.teacher_offline_lease_begin_sync(_lease_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_lease public.teacher_offline_leases%ROWTYPE;
  v_access public.teacher_access_control%ROWTYPE;
  v_day date := (now() AT TIME ZONE 'Africa/Luanda')::date;
BEGIN
  IF v_user IS NULL OR NOT public.has_role(v_user, 'professor')
     OR public.is_staff(v_user) OR public.is_coordinator(v_user) THEN
    RAISE EXCEPTION 'A autorização offline está disponível apenas para Professores elegíveis.';
  END IF;

  SELECT * INTO v_access
  FROM public.teacher_access_control
  WHERE user_id = v_user;

  IF NOT FOUND OR NOT v_access.enabled
     OR NOT (extract(isodow FROM now() AT TIME ZONE 'Africa/Luanda')::smallint = ANY(v_access.allowed_weekdays)) THEN
    RAISE EXCEPTION 'A autorização foi revogada ou já não é válida.';
  END IF;

  SELECT * INTO v_lease
  FROM public.teacher_offline_leases
  WHERE lease_id = _lease_id AND user_id = v_user
  FOR UPDATE;

  IF NOT FOUND OR v_lease.usage_date <> v_day OR v_lease.expires_at <= now() THEN
    RAISE EXCEPTION 'A autorização offline expirou ou não pertence a esta conta.';
  END IF;

  IF v_lease.status = 'consumed' OR v_lease.status = 'revoked' THEN
    RAISE EXCEPTION 'Esta autorização offline já foi utilizada ou revogada.';
  END IF;

  UPDATE public.teacher_offline_leases
  SET status = 'syncing',
      sync_deadline_at = now() + interval '15 minutes'
  WHERE lease_id = _lease_id;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.teacher_offline_lease_finish_sync(_lease_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  UPDATE public.teacher_offline_leases
  SET status = 'consumed', sync_deadline_at = NULL
  WHERE lease_id = _lease_id
    AND user_id = v_user
    AND status = 'syncing'
    AND sync_deadline_at > now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não foi possível concluir a autorização de sincronização.';
  END IF;
  RETURN true;
END;
$$;

-- O trigger continua a exigir credenciamento. Apenas uma sincronização aberta
-- com uma reserva válida pode gravar sem heartbeat online.
CREATE OR REPLACE FUNCTION public.enforce_teacher_daily_time()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_day date := (now() AT TIME ZONE 'Africa/Luanda')::date;
  v_usage public.teacher_daily_usage%ROWTYPE;
  v_access public.teacher_access_control%ROWTYPE;
  v_elapsed integer := 0;
  v_limit integer;
BEGIN
  IF v_user IS NULL OR NOT public.has_role(v_user, 'professor')
     OR public.is_staff(v_user) OR public.is_coordinator(v_user) THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_access
  FROM public.teacher_access_control
  WHERE user_id = v_user;

  IF NOT FOUND OR NOT v_access.enabled
     OR NOT (extract(isodow FROM now() AT TIME ZONE 'Africa/Luanda')::smallint = ANY(v_access.allowed_weekdays)) THEN
    RAISE EXCEPTION 'Autorização suspensa para hoje.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.teacher_offline_leases l
    WHERE l.user_id = v_user
      AND l.usage_date = v_day
      AND l.status = 'syncing'
      AND l.sync_deadline_at > now()
      AND l.expires_at > now()
  ) THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_usage
  FROM public.teacher_daily_usage
  WHERE user_id = v_user AND usage_date = v_day
  FOR UPDATE;

  IF NOT FOUND OR NOT v_usage.session_active
     OR v_usage.last_heartbeat_at IS NULL
     OR now() - v_usage.last_heartbeat_at > interval '45 seconds' THEN
    RAISE EXCEPTION 'Sessão expirada. Valide novamente o tempo de acesso.';
  END IF;

  v_limit := public.teacher_daily_limit_seconds(now()) + coalesce(v_usage.extra_seconds, 0);

  IF v_usage.last_heartbeat_at IS NOT NULL
     AND now() - v_usage.last_heartbeat_at <= interval '45 seconds' THEN
    v_elapsed := greatest(0, floor(extract(epoch FROM now() - v_usage.last_heartbeat_at))::integer);
  END IF;

  IF v_usage.used_seconds + v_elapsed >= v_limit THEN
    UPDATE public.teacher_daily_usage
    SET used_seconds = v_limit, session_active = false,
        last_heartbeat_at = NULL, updated_at = now()
    WHERE user_id = v_user AND usage_date = v_day;
    RAISE EXCEPTION 'Tempo diário terminado. Poderá lançar notas amanhã.';
  END IF;

  UPDATE public.teacher_daily_usage
  SET used_seconds = least(v_limit, used_seconds + v_elapsed),
      last_heartbeat_at = now(), updated_at = now()
  WHERE user_id = v_user AND usage_date = v_day;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.teacher_usage_reserve_offline() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.teacher_offline_lease_begin_sync(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.teacher_offline_lease_finish_sync(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.teacher_usage_reserve_offline() TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_offline_lease_begin_sync(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_offline_lease_finish_sync(uuid) TO authenticated;

COMMIT;
