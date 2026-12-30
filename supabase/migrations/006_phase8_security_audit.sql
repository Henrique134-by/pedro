-- ============================================================================
-- MEU CAPITAL — FASE 8: SCRIPT DE AUDITORIA DE SEGURANÇA (SOMENTE LEITURA)
-- ============================================================================
-- Objetivo:
--   Inspecionar todas as tabelas no schema `public`, confirmar se Row Level
--   Security (RLS) está ativado, listar todas as políticas existentes e
--   apontar rapidamente qualquer tabela que esteja sem RLS ou sem políticas.
--
-- Segurança:
--   Este script é 100% SOMENTE LEITURA (SELECT). Ele NÃO cria, altera nem
--   apaga tabelas, políticas ou dados reais.
--
-- Como executar:
--   Copie e cole este arquivo no SQL Editor do painel do Supabase e clique
--   em "Run".
-- ============================================================================

-- 1) Resumo de RLS por tabela no schema `public`
SELECT
  c.relname AS tabela,
  c.relrowsecurity AS rls_ativado,
  c.relforcerowsecurity AS rls_forcado,
  COUNT(p.policyname) AS total_politicas,
  CASE
    WHEN NOT c.relrowsecurity THEN 'ATENÇÃO: RLS DESATIVADO'
    WHEN COUNT(p.policyname) = 0 THEN 'ATENÇÃO: SEM POLÍTICAS'
    ELSE 'OK'
  END AS status_seguranca
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_policies p
  ON p.schemaname = n.nspname
  AND p.tablename = c.relname
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
GROUP BY c.relname, c.relrowsecurity, c.relforcerowsecurity
ORDER BY
  CASE
    WHEN NOT c.relrowsecurity THEN 0
    WHEN COUNT(p.policyname) = 0 THEN 1
    ELSE 2
  END,
  c.relname;

-- 2) Listagem detalhada de todas as políticas RLS em `public`
SELECT
  tablename AS tabela,
  policyname AS politica,
  cmd AS operacao,
  permissive AS permissiva,
  roles AS perfis,
  qual AS condicao_using,
  with_check AS condicao_with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, cmd, policyname;

-- 3) Tabelas esperadas pelo Meu Capital (verifica quais migrations já estão aplicadas)
WITH expected_tables(tabela, fase) AS (
  VALUES
    ('profiles', 'Fase 2'),
    ('accounts', 'Fase 2'),
    ('goals', 'Fase 2'),
    ('goal_contributions', 'Fase 2'),
    ('motorcycles', 'Fase 3'),
    ('motorcycle_costs', 'Fase 3'),
    ('fuel_entries', 'Fase 3'),
    ('delivery_shifts', 'Fase 3'),
    ('delivery_platform_entries', 'Fase 3'),
    ('employment_settings', 'Fase 4'),
    ('employment_entries', 'Fase 4'),
    ('categories', 'Fase 4'),
    ('transactions', 'Fase 4'),
    ('account_transfers', 'Fase 4'),
    ('debts', 'Fase 4/6'),
    ('debt_payments', 'Fase 4/6'),
    ('monthly_plans', 'Fase 4'),
    ('employment_configs', 'Fase 5'),
    ('payroll_entries', 'Fase 5'),
    ('vehicles', 'Fase 5'),
    ('vehicle_costs', 'Fase 5'),
    ('financial_goals', 'Fase 6'),
    ('financial_goal_contributions', 'Fase 6'),
    ('budget_plans', 'Fase 6'),
    ('financial_scenarios', 'Fase 6')
)
SELECT
  e.fase,
  e.tabela,
  CASE
    WHEN c.oid IS NULL THEN 'MIGRATION PENDENTE'
    WHEN NOT c.relrowsecurity THEN 'ATENÇÃO: RLS DESATIVADO'
    ELSE 'APLICADA + RLS ATIVO'
  END AS situacao
FROM expected_tables e
LEFT JOIN pg_class c
  ON c.relname = e.tabela
  AND c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
  AND c.relkind = 'r'
ORDER BY e.fase, e.tabela;

-- 4) Verifica se alguma tabela em `public` concede privilégios excessivos a `anon`
SELECT
  table_name AS tabela,
  grantee AS perfil,
  STRING_AGG(privilege_type, ', ' ORDER BY privilege_type) AS privilegios
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee = 'anon'
GROUP BY table_name, grantee
ORDER BY table_name;
