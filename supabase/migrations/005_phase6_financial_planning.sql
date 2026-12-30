/*
# Fase 6 — Planejamento Financeiro (Metas, Reservas, Orçamento Mensal/Anual, Dívidas e Cenários)

1. Novas tabelas e expansões seguras (sem perda de dados):
   - financial_goals: metas e reservas financeiras 100% personalizáveis (valores em REAIS).
     Preserva a tabela legada `goals` da Fase 2 (centavos) intacta e sem conflito.
   - financial_goal_contributions: depósitos e retiradas reais vinculadas a `financial_goals`
     (separada de `goal_contributions` da Fase 2 para evitar conflito de FK e de unidade centavos/reais).
   - debts / debt_payments: garante existência e expande `debts` com `interest_rate_monthly`
     de forma idempotente (compatível com a Fase 4).
   - budget_plans: planejamento mensal ('YYYY-MM') e anual ('YYYY') — planejado vs. realizado.
   - financial_scenarios: simulações de cenários salvas explicitamente pelo usuário.

2. Segurança:
   - Row Level Security (RLS) ativado em TODAS as tabelas.
   - Políticas separadas para SELECT, INSERT, UPDATE e DELETE travadas em auth.uid() = user_id.
   - Grants explícitos apenas para role authenticated.

3. Integridade:
   - Trigger que recalcula automaticamente financial_goals.current_amount (depósitos - retiradas)
     e só marca status = 'completed' quando current_amount >= target_amount.
   - Trigger que recalcula debts.remaining_balance e marca status = 'paid_off' quando <= 0.
*/

-- ============ METAS E RESERVAS ============

CREATE TABLE IF NOT EXISTS public.financial_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT '',
  goal_type text NOT NULL DEFAULT 'savings' CHECK (
    goal_type IN ('savings', 'emergency_reserve', 'purchase', 'life_project', 'investment', 'other')
  ),
  target_amount numeric(12, 2) NOT NULL CHECK (target_amount > 0),
  current_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  monthly_target numeric(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_target >= 0),
  target_date date,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'paused', 'completed')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.financial_goal_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES public.financial_goals(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  entry_type text NOT NULL DEFAULT 'deposit' CHECK (entry_type IN ('deposit', 'withdrawal')),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  contribution_date date NOT NULL DEFAULT CURRENT_DATE,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ DÍVIDAS (IDEMPOTENTE COM A FASE 4) ============

CREATE TABLE IF NOT EXISTS public.debts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  creditor text,
  original_amount numeric(12, 2) NOT NULL CHECK (original_amount > 0),
  remaining_balance numeric(12, 2) NOT NULL CHECK (remaining_balance >= 0),
  interest_rate_monthly numeric(8, 4) NOT NULL DEFAULT 0 CHECK (interest_rate_monthly >= 0),
  total_installments integer NOT NULL DEFAULT 1 CHECK (total_installments >= 1),
  installment_amount numeric(12, 2) NOT NULL CHECK (installment_amount > 0),
  first_due_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paid_off')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.debts
  ADD COLUMN IF NOT EXISTS interest_rate_monthly numeric(8, 4) NOT NULL DEFAULT 0
  CHECK (interest_rate_monthly >= 0);

CREATE TABLE IF NOT EXISTS public.debt_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  debt_id uuid NOT NULL REFERENCES public.debts(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  installment_number integer CHECK (installment_number IS NULL OR installment_number >= 1),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ PLANEJAMENTO MENSAL E ANUAL ============

CREATE TABLE IF NOT EXISTS public.budget_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  period_type text NOT NULL CHECK (period_type IN ('monthly', 'annual')),
  reference_period text NOT NULL CHECK (
    (period_type = 'monthly' AND reference_period ~ '^\d{4}-\d{2}$') OR
    (period_type = 'annual' AND reference_period ~ '^\d{4}$')
  ),
  expected_income numeric(12, 2) NOT NULL DEFAULT 0 CHECK (expected_income >= 0),
  expected_expenses numeric(12, 2) NOT NULL DEFAULT 0 CHECK (expected_expenses >= 0),
  expected_debt_payments numeric(12, 2) NOT NULL DEFAULT 0 CHECK (expected_debt_payments >= 0),
  planned_savings numeric(12, 2) NOT NULL DEFAULT 0 CHECK (planned_savings >= 0),
  planned_goals numeric(12, 2) NOT NULL DEFAULT 0 CHECK (planned_goals >= 0),
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT budget_plans_user_period_unique UNIQUE (user_id, period_type, reference_period)
);

-- ============ SIMULAÇÕES DE CENÁRIOS ============

CREATE TABLE IF NOT EXISTS public.financial_scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  monthly_income_delta numeric(12, 2) NOT NULL DEFAULT 0,
  monthly_expense_delta numeric(12, 2) NOT NULL DEFAULT 0,
  monthly_saving_amount numeric(12, 2) NOT NULL DEFAULT 0,
  months_horizon integer NOT NULL DEFAULT 12 CHECK (months_horizon > 0 AND months_horizon <= 600),
  annual_yield_rate numeric(8, 4) NOT NULL DEFAULT 0 CHECK (annual_yield_rate >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ ÍNDICES ============

CREATE INDEX IF NOT EXISTS idx_financial_goals_user_status
  ON public.financial_goals (user_id, status);
CREATE INDEX IF NOT EXISTS idx_financial_goal_contributions_user_goal
  ON public.financial_goal_contributions (user_id, goal_id);
CREATE INDEX IF NOT EXISTS idx_financial_goal_contributions_date
  ON public.financial_goal_contributions (user_id, contribution_date);
CREATE INDEX IF NOT EXISTS idx_debts_user_status
  ON public.debts (user_id, status);
CREATE INDEX IF NOT EXISTS idx_debt_payments_user_debt
  ON public.debt_payments (user_id, debt_id);
CREATE INDEX IF NOT EXISTS idx_budget_plans_user_period
  ON public.budget_plans (user_id, period_type, reference_period);
CREATE INDEX IF NOT EXISTS idx_financial_scenarios_user_id
  ON public.financial_scenarios (user_id);

-- ============ TRIGGERS DE INTEGRIDADE ============

CREATE OR REPLACE FUNCTION public.touch_planning_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_financial_goals_updated_at ON public.financial_goals;
CREATE TRIGGER trg_financial_goals_updated_at
  BEFORE UPDATE ON public.financial_goals
  FOR EACH ROW EXECUTE FUNCTION public.touch_planning_updated_at();

DROP TRIGGER IF EXISTS trg_budget_plans_updated_at ON public.budget_plans;
CREATE TRIGGER trg_budget_plans_updated_at
  BEFORE UPDATE ON public.budget_plans
  FOR EACH ROW EXECUTE FUNCTION public.touch_planning_updated_at();

CREATE OR REPLACE FUNCTION public.recalculate_financial_goal(target_goal_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_target numeric(12, 2);
  v_status text;
  v_net numeric(12, 2);
BEGIN
  SELECT target_amount, status INTO v_target, v_status
  FROM public.financial_goals
  WHERE id = target_goal_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COALESCE(
    SUM(CASE WHEN entry_type = 'withdrawal' THEN -amount ELSE amount END),
    0
  ) INTO v_net
  FROM public.financial_goal_contributions
  WHERE goal_id = target_goal_id;

  v_net := GREATEST(0, v_net);

  UPDATE public.financial_goals
  SET
    current_amount = v_net,
    status = CASE
      WHEN v_net >= v_target THEN 'completed'
      WHEN v_status = 'completed' THEN 'in_progress'
      ELSE v_status
    END,
    updated_at = now()
  WHERE id = target_goal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_financial_goal_from_contributions()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_financial_goal(OLD.goal_id);
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.goal_id IS DISTINCT FROM NEW.goal_id THEN
      PERFORM public.recalculate_financial_goal(OLD.goal_id);
    END IF;
    PERFORM public.recalculate_financial_goal(NEW.goal_id);
    RETURN NEW;
  ELSE
    PERFORM public.recalculate_financial_goal(NEW.goal_id);
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_financial_goal_contributions_sync ON public.financial_goal_contributions;
CREATE TRIGGER trg_financial_goal_contributions_sync
  AFTER INSERT OR UPDATE OR DELETE ON public.financial_goal_contributions
  FOR EACH ROW EXECUTE FUNCTION public.sync_financial_goal_from_contributions();

CREATE OR REPLACE FUNCTION public.sync_financial_goal_on_target_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.current_amount >= NEW.target_amount THEN
    NEW.status := 'completed';
  ELSIF NEW.status = 'completed' THEN
    NEW.status := 'in_progress';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_financial_goals_target_change ON public.financial_goals;
CREATE TRIGGER trg_financial_goals_target_change
  BEFORE INSERT OR UPDATE OF target_amount, status ON public.financial_goals
  FOR EACH ROW EXECUTE FUNCTION public.sync_financial_goal_on_target_change();

CREATE OR REPLACE FUNCTION public.recalculate_debt_balance(target_debt_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_original numeric(12, 2);
  v_paid numeric(12, 2);
  v_remaining numeric(12, 2);
BEGIN
  SELECT original_amount INTO v_original
  FROM public.debts
  WHERE id = target_debt_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_paid
  FROM public.debt_payments
  WHERE debt_id = target_debt_id;

  v_remaining := GREATEST(0, v_original - v_paid);

  UPDATE public.debts
  SET
    remaining_balance = v_remaining,
    status = CASE WHEN v_remaining <= 0 THEN 'paid_off' ELSE 'active' END,
    updated_at = now()
  WHERE id = target_debt_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_debt_balance_from_payments()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_debt_balance(OLD.debt_id);
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.debt_id IS DISTINCT FROM NEW.debt_id THEN
      PERFORM public.recalculate_debt_balance(OLD.debt_id);
    END IF;
    PERFORM public.recalculate_debt_balance(NEW.debt_id);
    RETURN NEW;
  ELSE
    PERFORM public.recalculate_debt_balance(NEW.debt_id);
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_debt_payments_sync ON public.debt_payments;
CREATE TRIGGER trg_debt_payments_sync
  AFTER INSERT OR UPDATE OR DELETE ON public.debt_payments
  FOR EACH ROW EXECUTE FUNCTION public.sync_debt_balance_from_payments();

-- ============ PERMISSÕES E ROW LEVEL SECURITY ============

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.financial_goals,
  public.financial_goal_contributions,
  public.debts,
  public.debt_payments,
  public.budget_plans,
  public.financial_scenarios
TO authenticated;

ALTER TABLE public.financial_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_goal_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debt_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_scenarios ENABLE ROW LEVEL SECURITY;

-- financial_goals
DROP POLICY IF EXISTS financial_goals_select ON public.financial_goals;
DROP POLICY IF EXISTS financial_goals_insert ON public.financial_goals;
DROP POLICY IF EXISTS financial_goals_update ON public.financial_goals;
DROP POLICY IF EXISTS financial_goals_delete ON public.financial_goals;

CREATE POLICY financial_goals_select ON public.financial_goals
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY financial_goals_insert ON public.financial_goals
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY financial_goals_update ON public.financial_goals
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY financial_goals_delete ON public.financial_goals
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- financial_goal_contributions
DROP POLICY IF EXISTS financial_goal_contributions_select ON public.financial_goal_contributions;
DROP POLICY IF EXISTS financial_goal_contributions_insert ON public.financial_goal_contributions;
DROP POLICY IF EXISTS financial_goal_contributions_update ON public.financial_goal_contributions;
DROP POLICY IF EXISTS financial_goal_contributions_delete ON public.financial_goal_contributions;

CREATE POLICY financial_goal_contributions_select ON public.financial_goal_contributions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY financial_goal_contributions_insert ON public.financial_goal_contributions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY financial_goal_contributions_update ON public.financial_goal_contributions
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY financial_goal_contributions_delete ON public.financial_goal_contributions
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- debts
DROP POLICY IF EXISTS debts_select ON public.debts;
DROP POLICY IF EXISTS debts_insert ON public.debts;
DROP POLICY IF EXISTS debts_update ON public.debts;
DROP POLICY IF EXISTS debts_delete ON public.debts;

CREATE POLICY debts_select ON public.debts
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY debts_insert ON public.debts
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY debts_update ON public.debts
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY debts_delete ON public.debts
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- debt_payments
DROP POLICY IF EXISTS debt_payments_select ON public.debt_payments;
DROP POLICY IF EXISTS debt_payments_insert ON public.debt_payments;
DROP POLICY IF EXISTS debt_payments_update ON public.debt_payments;
DROP POLICY IF EXISTS debt_payments_delete ON public.debt_payments;

CREATE POLICY debt_payments_select ON public.debt_payments
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY debt_payments_insert ON public.debt_payments
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY debt_payments_update ON public.debt_payments
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY debt_payments_delete ON public.debt_payments
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- budget_plans
DROP POLICY IF EXISTS budget_plans_select ON public.budget_plans;
DROP POLICY IF EXISTS budget_plans_insert ON public.budget_plans;
DROP POLICY IF EXISTS budget_plans_update ON public.budget_plans;
DROP POLICY IF EXISTS budget_plans_delete ON public.budget_plans;

CREATE POLICY budget_plans_select ON public.budget_plans
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY budget_plans_insert ON public.budget_plans
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY budget_plans_update ON public.budget_plans
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY budget_plans_delete ON public.budget_plans
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- financial_scenarios
DROP POLICY IF EXISTS financial_scenarios_select ON public.financial_scenarios;
DROP POLICY IF EXISTS financial_scenarios_insert ON public.financial_scenarios;
DROP POLICY IF EXISTS financial_scenarios_update ON public.financial_scenarios;
DROP POLICY IF EXISTS financial_scenarios_delete ON public.financial_scenarios;

CREATE POLICY financial_scenarios_select ON public.financial_scenarios
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY financial_scenarios_insert ON public.financial_scenarios
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY financial_scenarios_update ON public.financial_scenarios
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY financial_scenarios_delete ON public.financial_scenarios
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
