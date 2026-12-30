/*
# Fase 4 — Emprego Formal (12x36), Financeiro Pessoal Completo, Dívidas/Parcelamentos e Planejamento Mensal

1. Novas tabelas:
   - employment_settings: configuração 100% editável do emprego formal (escala 12x36).
   - employment_entries: histórico real de salários, adiantamentos, adicional noturno, horas extras, benefícios e descontos.
   - categories: categorias separadas por domínio (personal | professional) e tipo (income | expense).
   - transactions: receitas e despesas pessoais/profissionais com controle de previsto, pago e atrasado.
   - account_transfers: transferências entre contas (NÃO geram receita ou despesa fictícia).
   - debts: dívidas e parcelamentos com saldo devedor atualizado automaticamente.
   - debt_payments: pagamentos de parcelas vinculados a uma dívida.
   - monthly_plans: planejamento mensal (previsto vs. realizado) por usuário e mês de referência.

2. Segurança:
   - Row Level Security (RLS) ativado em TODAS as tabelas.
   - Políticas separadas para SELECT, INSERT, UPDATE e DELETE travadas em auth.uid() = user_id.
   - Grants explícitos apenas para role authenticated.

3. Integridade:
   - Trigger que recalcula automaticamente debts.remaining_balance e debts.status a partir de debt_payments.
   - Trigger que recalcula remaining_balance quando debts.original_amount é editado.
   - Triggers de updated_at em employment_settings, debts e monthly_plans.
   - Constraint CHECK impedindo transferência da mesma conta para ela mesma.
*/

-- ============ TABELAS ============

CREATE TABLE IF NOT EXISTS public.employment_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  company_name text NOT NULL DEFAULT '',
  role_title text NOT NULL DEFAULT '',
  base_salary numeric(12, 2) NOT NULL DEFAULT 0 CHECK (base_salary >= 0),
  night_shift_bonus numeric(12, 2) NOT NULL DEFAULT 0 CHECK (night_shift_bonus >= 0),
  overtime_rate numeric(12, 2) NOT NULL DEFAULT 0 CHECK (overtime_rate >= 0),
  benefits_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (benefits_amount >= 0),
  default_discounts numeric(12, 2) NOT NULL DEFAULT 0 CHECK (default_discounts >= 0),
  shift_start_date date NOT NULL DEFAULT CURRENT_DATE,
  shift_type text NOT NULL DEFAULT 'day' CHECK (shift_type IN ('night', 'day')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employment_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  reference_month text NOT NULL CHECK (reference_month ~ '^\d{4}-\d{2}$'),
  entry_type text NOT NULL CHECK (
    entry_type IN ('salary', 'advance', 'night_bonus', 'overtime', 'benefit', 'discount', 'other')
  ),
  description text NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  due_date date,
  paid_date date,
  status text NOT NULL DEFAULT 'expected' CHECK (status IN ('expected', 'received', 'deducted')),
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('income', 'expense')),
  scope text NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal', 'professional')),
  color text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  scope text NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal', 'professional')),
  type text NOT NULL CHECK (type IN ('income', 'expense')),
  description text NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  due_date date NOT NULL DEFAULT CURRENT_DATE,
  paid_date date,
  status text NOT NULL DEFAULT 'expected' CHECK (status IN ('expected', 'paid', 'overdue')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.account_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  from_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  to_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  transfer_date date NOT NULL DEFAULT CURRENT_DATE,
  description text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT account_transfers_distinct_accounts CHECK (from_account_id <> to_account_id)
);

CREATE TABLE IF NOT EXISTS public.debts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  creditor text,
  original_amount numeric(12, 2) NOT NULL CHECK (original_amount > 0),
  remaining_balance numeric(12, 2) NOT NULL CHECK (remaining_balance >= 0),
  total_installments integer NOT NULL DEFAULT 1 CHECK (total_installments >= 1),
  installment_amount numeric(12, 2) NOT NULL CHECK (installment_amount > 0),
  first_due_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paid_off')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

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

CREATE TABLE IF NOT EXISTS public.monthly_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  reference_month text NOT NULL CHECK (reference_month ~ '^\d{4}-\d{2}$'),
  expected_income numeric(12, 2) NOT NULL DEFAULT 0 CHECK (expected_income >= 0),
  expected_expenses numeric(12, 2) NOT NULL DEFAULT 0 CHECK (expected_expenses >= 0),
  planned_savings numeric(12, 2) NOT NULL DEFAULT 0 CHECK (planned_savings >= 0),
  planned_goals numeric(12, 2) NOT NULL DEFAULT 0 CHECK (planned_goals >= 0),
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT monthly_plans_user_month_unique UNIQUE (user_id, reference_month)
);

-- ============ ÍNDICES ============

CREATE INDEX IF NOT EXISTS idx_employment_entries_user_month
  ON public.employment_entries (user_id, reference_month);
CREATE INDEX IF NOT EXISTS idx_categories_user_scope
  ON public.categories (user_id, scope, type);
CREATE INDEX IF NOT EXISTS idx_transactions_user_due
  ON public.transactions (user_id, due_date);
CREATE INDEX IF NOT EXISTS idx_transactions_user_scope_status
  ON public.transactions (user_id, scope, status);
CREATE INDEX IF NOT EXISTS idx_account_transfers_user_date
  ON public.account_transfers (user_id, transfer_date);
CREATE INDEX IF NOT EXISTS idx_debts_user_status
  ON public.debts (user_id, status);
CREATE INDEX IF NOT EXISTS idx_debt_payments_user_debt
  ON public.debt_payments (user_id, debt_id);
CREATE INDEX IF NOT EXISTS idx_monthly_plans_user_month
  ON public.monthly_plans (user_id, reference_month);

-- ============ TRIGGERS DE INTEGRIDADE ============

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employment_settings_updated_at ON public.employment_settings;
CREATE TRIGGER trg_employment_settings_updated_at
  BEFORE UPDATE ON public.employment_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_monthly_plans_updated_at ON public.monthly_plans;
CREATE TRIGGER trg_monthly_plans_updated_at
  BEFORE UPDATE ON public.monthly_plans
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

CREATE OR REPLACE FUNCTION public.sync_debt_on_original_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_paid numeric(12, 2);
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO v_paid
  FROM public.debt_payments
  WHERE debt_id = NEW.id;

  NEW.remaining_balance := GREATEST(0, NEW.original_amount - v_paid);
  NEW.status := CASE WHEN NEW.remaining_balance <= 0 THEN 'paid_off' ELSE 'active' END;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_debts_original_change ON public.debts;
CREATE TRIGGER trg_debts_original_change
  BEFORE UPDATE OF original_amount ON public.debts
  FOR EACH ROW EXECUTE FUNCTION public.sync_debt_on_original_change();

-- ============ PERMISSÕES E ROW LEVEL SECURITY ============

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.employment_settings,
  public.employment_entries,
  public.categories,
  public.transactions,
  public.account_transfers,
  public.debts,
  public.debt_payments,
  public.monthly_plans
TO authenticated;

ALTER TABLE public.employment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employment_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debt_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_plans ENABLE ROW LEVEL SECURITY;

-- employment_settings
DROP POLICY IF EXISTS employment_settings_select ON public.employment_settings;
DROP POLICY IF EXISTS employment_settings_insert ON public.employment_settings;
DROP POLICY IF EXISTS employment_settings_update ON public.employment_settings;
DROP POLICY IF EXISTS employment_settings_delete ON public.employment_settings;

CREATE POLICY employment_settings_select ON public.employment_settings
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY employment_settings_insert ON public.employment_settings
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY employment_settings_update ON public.employment_settings
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY employment_settings_delete ON public.employment_settings
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- employment_entries
DROP POLICY IF EXISTS employment_entries_select ON public.employment_entries;
DROP POLICY IF EXISTS employment_entries_insert ON public.employment_entries;
DROP POLICY IF EXISTS employment_entries_update ON public.employment_entries;
DROP POLICY IF EXISTS employment_entries_delete ON public.employment_entries;

CREATE POLICY employment_entries_select ON public.employment_entries
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY employment_entries_insert ON public.employment_entries
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY employment_entries_update ON public.employment_entries
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY employment_entries_delete ON public.employment_entries
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- categories
DROP POLICY IF EXISTS categories_select ON public.categories;
DROP POLICY IF EXISTS categories_insert ON public.categories;
DROP POLICY IF EXISTS categories_update ON public.categories;
DROP POLICY IF EXISTS categories_delete ON public.categories;

CREATE POLICY categories_select ON public.categories
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY categories_insert ON public.categories
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY categories_update ON public.categories
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY categories_delete ON public.categories
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- transactions
DROP POLICY IF EXISTS transactions_select ON public.transactions;
DROP POLICY IF EXISTS transactions_insert ON public.transactions;
DROP POLICY IF EXISTS transactions_update ON public.transactions;
DROP POLICY IF EXISTS transactions_delete ON public.transactions;

CREATE POLICY transactions_select ON public.transactions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY transactions_insert ON public.transactions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY transactions_update ON public.transactions
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY transactions_delete ON public.transactions
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- account_transfers
DROP POLICY IF EXISTS account_transfers_select ON public.account_transfers;
DROP POLICY IF EXISTS account_transfers_insert ON public.account_transfers;
DROP POLICY IF EXISTS account_transfers_update ON public.account_transfers;
DROP POLICY IF EXISTS account_transfers_delete ON public.account_transfers;

CREATE POLICY account_transfers_select ON public.account_transfers
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY account_transfers_insert ON public.account_transfers
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY account_transfers_update ON public.account_transfers
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY account_transfers_delete ON public.account_transfers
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

-- monthly_plans
DROP POLICY IF EXISTS monthly_plans_select ON public.monthly_plans;
DROP POLICY IF EXISTS monthly_plans_insert ON public.monthly_plans;
DROP POLICY IF EXISTS monthly_plans_update ON public.monthly_plans;
DROP POLICY IF EXISTS monthly_plans_delete ON public.monthly_plans;

CREATE POLICY monthly_plans_select ON public.monthly_plans
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY monthly_plans_insert ON public.monthly_plans
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY monthly_plans_update ON public.monthly_plans
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY monthly_plans_delete ON public.monthly_plans
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
