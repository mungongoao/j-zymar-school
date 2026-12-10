-- AUDITORIA SOMENTE DE LEITURA: não altera contas, perfis ou telefones.
-- J. Zymar / KAMALA: verifica telefone em Auth e nos metadados de registo.
-- Nestes projetos, profiles.telefone só passa a existir após a migração proposta.
WITH base AS (
  SELECT
    p.id AS user_id,
    p.nome,
    p.cargo_pretendido,
    p.status,
    u.phone AS telefone_auth,
    NULLIF(BTRIM(u.raw_user_meta_data->>'telefone'), '') AS telefone_metadata,
    COALESCE(NULLIF(BTRIM(u.phone), ''),
             NULLIF(BTRIM(u.raw_user_meta_data->>'telefone'), '')) AS telefone_fonte
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
),
normalizado AS (
  SELECT *,
    CASE
      WHEN telefone_fonte IS NULL THEN NULL
      WHEN LEFT(REGEXP_REPLACE(telefone_fonte, '[^0-9]', '', 'g'), 3) = '244'
        THEN SUBSTRING(REGEXP_REPLACE(telefone_fonte, '[^0-9]', '', 'g') FROM 4)
      ELSE REGEXP_REPLACE(telefone_fonte, '[^0-9]', '', 'g')
    END AS telefone_normalizado
  FROM base
),
duplicados AS (
  SELECT telefone_normalizado, COUNT(DISTINCT user_id) AS total_contas
  FROM normalizado
  WHERE telefone_normalizado IS NOT NULL AND telefone_normalizado <> ''
  GROUP BY telefone_normalizado
  HAVING COUNT(DISTINCT user_id) > 1
)
SELECT n.user_id, n.nome, n.cargo_pretendido, n.status,
       n.telefone_auth, n.telefone_metadata, n.telefone_normalizado,
       d.total_contas
FROM normalizado n
JOIN duplicados d USING (telefone_normalizado)
ORDER BY n.telefone_normalizado, n.nome;
