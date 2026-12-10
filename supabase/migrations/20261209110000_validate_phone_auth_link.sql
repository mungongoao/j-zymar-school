-- Valida o contacto e associa-o ao Supabase Auth numa única transacção.
-- Só um ADM autenticado pode executar esta função. A validação deve ocorrer
-- após conferência da titularidade por um procedimento externo/presencial.
CREATE OR REPLACE FUNCTION public.validar_telefone_utilizador(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_telefone text;
  v_status text;
  v_auth_user_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão não autenticada.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Apenas o ADM pode validar telefones.';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'O ADM não pode validar o próprio telefone.';
  END IF;

  SELECT telefone, telefone_status
    INTO v_telefone, v_status
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil não encontrado.';
  END IF;

  IF v_telefone IS NULL OR btrim(v_telefone) = '' THEN
    RAISE EXCEPTION 'Este utilizador ainda não registou um telefone.';
  END IF;

  IF v_telefone !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'O telefone não está num formato internacional válido.';
  END IF;

  IF v_status = 'VALIDADO' THEN
    RETURN true;
  END IF;

  IF v_status IS DISTINCT FROM 'PENDENTE' THEN
    RAISE EXCEPTION 'Estado de validação não reconhecido.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM auth.users
    WHERE phone = v_telefone AND id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'Este telefone já está associado a outra conta de autenticação.';
  END IF;

  UPDATE auth.users
  SET phone = v_telefone,
      phone_confirmed_at = now(),
      updated_at = now()
  WHERE id = p_user_id
  RETURNING id INTO v_auth_user_id;

  IF v_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'Conta de autenticação não encontrada. Contacte o suporte antes de validar.';
  END IF;

  UPDATE public.profiles
  SET telefone_status = 'VALIDADO',
      telefone_validado_em = now(),
      telefone_validado_por = auth.uid()
  WHERE id = p_user_id;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.validar_telefone_utilizador(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validar_telefone_utilizador(uuid) TO authenticated;
