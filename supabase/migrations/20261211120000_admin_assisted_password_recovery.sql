-- Recuperação de acesso assistida exclusivamente pelo ADM, sem email ou SMS.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.password_recovery_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'PENDENTE'
    CHECK (status IN ('PENDENTE', 'CONCLUIDO', 'REJEITADO')),
  created_at timestamptz NOT NULL DEFAULT now(),
  handled_at timestamptz,
  handled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS password_recovery_requests_pending_created_idx
  ON public.password_recovery_requests (created_at DESC)
  WHERE status = 'PENDENTE';

CREATE UNIQUE INDEX IF NOT EXISTS password_recovery_requests_one_pending_per_user_idx
  ON public.password_recovery_requests (user_id)
  WHERE status = 'PENDENTE';

ALTER TABLE public.password_recovery_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.password_recovery_requests FROM anon, authenticated;
GRANT ALL ON TABLE public.password_recovery_requests TO service_role;

COMMENT ON COLUMN public.profiles.must_change_password IS
  'Quando true, o utilizador deve substituir a palavra-passe temporária antes de aceder ao sistema.';
