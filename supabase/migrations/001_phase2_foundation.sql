/*
# Fase 2 — Fundação de segurança, banco de dados e metas financeiras reais

1. Tabelas:
   - profiles: dados básicos do usuário (id = auth.users.id)
   - accounts: contas/carteiras do usuário ('checking' | 'wallet' | 'savings' | 'cash')
   - goals: metas financeiras ('in_progress' | 'completed')
   - goal_contributions: dinheiro reservado para uma meta (NÃO é despesa comum)
2. Segurança:
   - RLS ativado em todas as tabelas, travando SELECT, INSERT, UPDATE e DELETE
     exclusivamente em auth.uid() = user_id (ou auth.uid() = id em profiles).
3. Gatilhos:
   - recalc_goal_current_amount(): recalcula goals.current_amount pela soma real
     de goal_contributions após INSERT, UPDATE ou DELETE.
   - sync_goal_status(): só marca goals.status = 'completed' quando
     current_amount >= target_amount.
*/

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'checking' CHECK (type IN ('checking', 'wallet', 'savings', 'cash')),
  initial_balance bigint NOT NULL DEFAULT 0 CHECK (initial_balance >= 0),
  current_balance bigint NOT NULL DEFAULT 0 CHECK (current_balance >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'outros',
  target_amount bigint NOT NULL CHECK (target_amount > 0),
  current_amount bigint NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  target_date date,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.goal_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  contribution_date date NOT NULL DEFAULT CURRENT_DATE,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON public.accounts (user_id);
CREATE INDEX IF NOT EXISTS idx_goals_user_id ON public.goals (user_id);
CREATE INDEX IF NOT EXISTS idx_goal_contributions_user_id ON public.goal_contributions (user_id);
CREATE INDEX IF NOT EXISTS idx_goal_contributions_goal_id ON public.goal_contributions (goal_id);
CREATE INDEX IF NOT EXISTS idx_goal_contributions_account_id ON public.goal_contributions (account_id);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_contributions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goal_contributions TO authenticated;

-- profiles
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Users can delete own profile" ON public.profiles;
CREATE POLICY "Users can delete own profile" ON public.profiles FOR DELETE TO authenticated USING (auth.uid() = id);

-- accounts
DROP POLICY IF EXISTS "Users can view own accounts" ON public.accounts;
CREATE POLICY "Users can view own accounts" ON public.accounts FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own accounts" ON public.accounts;
CREATE POLICY "Users can insert own accounts" ON public.accounts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own accounts" ON public.accounts;
CREATE POLICY "Users can update own accounts" ON public.accounts FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own accounts" ON public.accounts;
CREATE POLICY "Users can delete own accounts" ON public.accounts FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- goals
DROP POLICY IF EXISTS "Users can view own goals" ON public.goals;
CREATE POLICY "Users can view own goals" ON public.goals FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own goals" ON public.goals;
CREATE POLICY "Users can insert own goals" ON public.goals FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own goals" ON public.goals;
CREATE POLICY "Users can update own goals" ON public.goals FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own goals" ON public.goals;
CREATE POLICY "Users can delete own goals" ON public.goals FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- goal_contributions
DROP POLICY IF EXISTS "Users can view own contributions" ON public.goal_contributions;
CREATE POLICY "Users can view own contributions" ON public.goal_contributions FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own contributions" ON public.goal_contributions;
CREATE POLICY "Users can insert own contributions" ON public.goal_contributions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own contributions" ON public.goal_contributions;
CREATE POLICY "Users can update own contributions" ON public.goal_contributions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own contributions" ON public.goal_contributions;
CREATE POLICY "Users can delete own contributions" ON public.goal_contributions FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Recalcula goals.current_amount pela soma real das contribuições
CREATE OR REPLACE FUNCTION public.recalc_goal_current_amount() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_goal_id uuid;
BEGIN
  v_goal_id := COALESCE(NEW.goal_id, OLD.goal_id);
  IF v_goal_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.goals
  SET current_amount = COALESCE((
    SELECT SUM(amount) FROM public.goal_contributions WHERE goal_id = v_goal_id
  ), 0)
  WHERE id = v_goal_id;

  IF TG_OP = 'UPDATE' AND OLD.goal_id IS DISTINCT FROM NEW.goal_id THEN
    UPDATE public.goals
    SET current_amount = COALESCE((
      SELECT SUM(amount) FROM public.goal_contributions WHERE goal_id = OLD.goal_id
    ), 0)
    WHERE id = OLD.goal_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_goal_contributions_recalc ON public.goal_contributions;
CREATE TRIGGER trg_goal_contributions_recalc
AFTER INSERT OR UPDATE OF amount, goal_id OR DELETE ON public.goal_contributions
FOR EACH ROW EXECUTE FUNCTION public.recalc_goal_current_amount();

REVOKE EXECUTE ON FUNCTION public.recalc_goal_current_amount() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalc_goal_current_amount() TO authenticated;

-- Status da meta: concluída apenas quando current_amount >= target_amount
CREATE OR REPLACE FUNCTION public.sync_goal_status() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.current_amount >= NEW.target_amount AND NEW.status = 'in_progress' THEN
    NEW.status := 'completed';
  ELSIF NEW.current_amount < NEW.target_amount AND NEW.status = 'completed' THEN
    NEW.status := 'in_progress';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_goals_sync_status ON public.goals;
CREATE TRIGGER trg_goals_sync_status
BEFORE INSERT OR UPDATE OF current_amount, target_amount, status ON public.goals
FOR EACH ROW EXECUTE FUNCTION public.sync_goal_status();

REVOKE EXECUTE ON FUNCTION public.sync_goal_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_goal_status() TO authenticated;
