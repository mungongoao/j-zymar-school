-- Preparação não destrutiva para autenticação por telefone e identificador único.
-- Não altera números de telefone existentes nem os torna únicos: o 5002 possui
-- números repetidos que precisam de resolução individual, sem associação arbitrária.
-- A autenticação por telefone sem SMS exige também configuração do provedor
-- Phone no Supabase Auth (phone confirmations desactivadas) antes da activação.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS telefone text,
  ADD COLUMN IF NOT EXISTS account_code text
    NOT NULL DEFAULT (
      'ID-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
    );

-- O email passa a ser opcional no perfil. Contas antigas e respectivos emails
-- são preservados; não são criados emails fictícios.
ALTER TABLE public.profiles
  ALTER COLUMN email DROP NOT NULL;

-- O identificador gerado é único e não depende do nome, telefone ou palavra-passe.
CREATE UNIQUE INDEX IF NOT EXISTS profiles_account_code_uidx
  ON public.profiles (account_code);

-- Sincroniza apenas o telefone enviado nos metadados do registo Auth.
-- Não actualiza contas existentes nem altera telefones repetidos.
CREATE OR REPLACE FUNCTION public.sync_profile_phone_from_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  UPDATE public.profiles
  SET telefone = NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'telefone'), '')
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
