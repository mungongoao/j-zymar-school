-- Generate a stable, unique, immutable account code for every profile.
-- The code is derived from auth.users.id (UUID), so existing account identities,
-- passwords, roles, and related records remain unchanged.
BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS codigo_conta text;

UPDATE public.profiles
SET codigo_conta = 'JZY-' || pg_catalog.upper(pg_catalog.replace(id::text, '-', ''))
WHERE codigo_conta IS NULL OR pg_catalog.btrim(codigo_conta) = '';

CREATE UNIQUE INDEX IF NOT EXISTS profiles_codigo_conta_uidx
  ON public.profiles (codigo_conta);

ALTER TABLE public.profiles
  ALTER COLUMN codigo_conta SET NOT NULL;

COMMENT ON COLUMN public.profiles.codigo_conta IS
  'Unique immutable account identifier derived from the profile UUID.';

CREATE OR REPLACE FUNCTION public.gerar_codigo_conta_perfil()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.codigo_conta := 'JZY-' || pg_catalog.upper(pg_catalog.replace(NEW.id::text, '-', ''));
    RETURN NEW;
  END IF;

  IF NEW.codigo_conta IS DISTINCT FROM OLD.codigo_conta THEN
    RAISE EXCEPTION 'O Código Único da Conta não pode ser alterado.';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_gerar_codigo_conta_perfil ON public.profiles;
CREATE TRIGGER trg_gerar_codigo_conta_perfil
BEFORE INSERT OR UPDATE OF codigo_conta
ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.gerar_codigo_conta_perfil();

REVOKE ALL ON FUNCTION public.gerar_codigo_conta_perfil() FROM PUBLIC, anon, authenticated;

COMMIT;
