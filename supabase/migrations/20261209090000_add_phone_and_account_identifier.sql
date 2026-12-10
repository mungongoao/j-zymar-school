-- Preparação não destrutiva para autenticação por telefone e identificador único.
-- Não elimina nem altera credenciais, cargos, permissões ou registos de alunos.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS telefone text,
  ADD COLUMN IF NOT EXISTS account_code text
    NOT NULL DEFAULT ('ID-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)));

ALTER TABLE public.profiles ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN account_code
  SET DEFAULT ('ID-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)));

CREATE UNIQUE INDEX IF NOT EXISTS profiles_account_code_uidx
  ON public.profiles (account_code);

-- Preenche apenas telefones vazios a partir da conta Auth correspondente.
-- Qualquer telefone já guardado no perfil é preservado.
UPDATE public.profiles AS p
SET telefone = COALESCE(
  NULLIF(pg_catalog.btrim(u.phone), ''),
  NULLIF(pg_catalog.btrim(u.raw_user_meta_data->>'telefone'), '')
)
FROM auth.users AS u
WHERE p.id = u.id
  AND (p.telefone IS NULL OR pg_catalog.btrim(p.telefone) = '')
  AND (
    NULLIF(pg_catalog.btrim(u.phone), '') IS NOT NULL
    OR NULLIF(pg_catalog.btrim(u.raw_user_meta_data->>'telefone'), '') IS NOT NULL
  );

-- Sincroniza os dados do novo registo sem sobrescrever dados antigos não vazios.
CREATE OR REPLACE FUNCTION public.sync_profile_phone_from_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  UPDATE public.profiles
  SET
    telefone = COALESCE(
      NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'telefone'), ''),
      NULLIF(pg_catalog.btrim(NEW.phone), ''),
      telefone
    ),
    email = CASE
      WHEN NEW.raw_user_meta_data ? 'email_contacto'
        THEN NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'email_contacto'), '')
      ELSE email
    END
  WHERE id = NEW.id;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS zz_sync_profile_phone_after_auth_insert ON auth.users;
CREATE TRIGGER zz_sync_profile_phone_after_auth_insert
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.sync_profile_phone_from_auth();

REVOKE ALL ON FUNCTION public.sync_profile_phone_from_auth()
  FROM PUBLIC, anon, authenticated;
