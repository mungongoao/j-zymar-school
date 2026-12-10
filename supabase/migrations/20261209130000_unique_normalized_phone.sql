-- Impede duplicação de telefones entre perfis, incluindo formatos
-- equivalentes com ou sem o indicativo +244.
-- Não elimina nem modifica telefones existentes.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE telefone IS NOT NULL AND btrim(telefone) <> ''
    GROUP BY (
      CASE
        WHEN regexp_replace(telefone, '\D', '', 'g') LIKE '244%'
          THEN substring(regexp_replace(telefone, '\D', '', 'g') FROM 4)
        ELSE regexp_replace(telefone, '\D', '', 'g')
      END
    )
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Existem telefones duplicados em profiles. Corrija-os antes de aplicar o índice único.';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_telefone_normalizado_uidx
ON public.profiles (
  (
    CASE
      WHEN regexp_replace(telefone, '\D', '', 'g') LIKE '244%'
        THEN substring(regexp_replace(telefone, '\D', '', 'g') FROM 4)
      ELSE regexp_replace(telefone, '\D', '', 'g')
    END
  )
)
WHERE telefone IS NOT NULL AND btrim(telefone) <> '';
