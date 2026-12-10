-- Preserva o acesso por telefone das contas antigas que já tinham
-- telefone confirmado no Supabase Auth antes desta implementação.
-- Novos registos continuam PENDENTES até validação pelo ADM.
BEGIN;

ALTER TABLE public.profiles DISABLE TRIGGER trg_guard_phone_validation_fields;

UPDATE public.profiles AS p
SET telefone_status = 'VALIDADO',
    telefone_validado_em = COALESCE(u.phone_confirmed_at, now()),
    telefone_validado_por = NULL
FROM auth.users AS u
WHERE u.id = p.id
  AND u.phone_confirmed_at IS NOT NULL
  AND u.phone IS NOT NULL
  AND p.telefone IS NOT NULL
  AND regexp_replace(regexp_replace(u.phone, '\D', '', 'g'), '^244', '') =
      regexp_replace(regexp_replace(p.telefone, '\D', '', 'g'), '^244', '')
  AND p.telefone_status = 'PENDENTE';

ALTER TABLE public.profiles ENABLE TRIGGER trg_guard_phone_validation_fields;

COMMIT;
