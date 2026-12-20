-- Recuperação de palavra-passe por ID com aprovação do ADM.
CREATE TABLE IF NOT EXISTS public.password_recovery_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'PENDENTE',
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id)
);

-- Compatibilidade com a tabela de pedidos que já possa existir no projecto.
ALTER TABLE public.password_recovery_requests
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'PENDENTE',
  ADD COLUMN IF NOT EXISTS requested_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES public.profiles(id);

CREATE INDEX IF NOT EXISTS password_recovery_requests_pending_idx
  ON public.password_recovery_requests(status, requested_at DESC);

ALTER TABLE public.password_recovery_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can read password recovery requests" ON public.password_recovery_requests;
CREATE POLICY "Admins can read password recovery requests"
  ON public.password_recovery_requests FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

REVOKE ALL ON public.password_recovery_requests FROM anon, authenticated;
GRANT SELECT ON public.password_recovery_requests TO authenticated;
