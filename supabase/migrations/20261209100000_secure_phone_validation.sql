-- Protege o estado de validação do telefone e mantém a validação sob controlo do ADM.
-- Não altera credenciais, cargos, permissões existentes nem dados escolares.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS telefone_status text NOT NULL DEFAULT 'PENDENTE',
  ADD COLUMN IF NOT EXISTS telefone_validado_em timestamptz,
  ADD COLUMN IF NOT EXISTS telefone_validado_por uuid;

CREATE OR REPLACE FUNCTION public.guard_phone_validation_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.telefone_status IS DISTINCT FROM OLD.telefone_status
     OR NEW.telefone_validado_em IS DISTINCT FROM OLD.telefone_validado_em
     OR NEW.telefone_validado_por IS DISTINCT FROM OLD.telefone_validado_por THEN
    IF auth.uid() IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE user_id = auth.uid()
        AND role = 'admin'
    ) THEN
      RAISE EXCEPTION 'Apenas o ADM pode alterar o estado de validação do telefone.';
    END IF;
  END IF;

  IF NEW.telefone IS DISTINCT FROM OLD.telefone THEN
    NEW.telefone_status := 'PENDENTE';
    NEW.telefone_validado_em := NULL;
    NEW.telefone_validado_por := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_reset_phone_validation ON public.profiles;
DROP TRIGGER IF EXISTS trg_guard_phone_validation_fields ON public.profiles;

CREATE TRIGGER trg_guard_phone_validation_fields
BEFORE UPDATE OF telefone, telefone_status, telefone_validado_em, telefone_validado_por
ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.guard_phone_validation_fields();

CREATE OR REPLACE FUNCTION public.validar_telefone_utilizador(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão não autenticada.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Apenas o ADM pode validar telefones.';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'O ADM não pode validar o próprio telefone.';
  END IF;

  UPDATE public.profiles
  SET
    telefone_status = 'VALIDADO',
    telefone_validado_em = now(),
    telefone_validado_por = auth.uid()
  WHERE id = p_user_id
    AND telefone IS NOT NULL
    AND btrim(telefone) <> ''
    AND telefone_status = 'PENDENTE';

  RETURN FOUND;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_phone_validation_fields() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validar_telefone_utilizador(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validar_telefone_utilizador(uuid) TO authenticated;
