/*
# Fase 5 — Emprego Formal e Veículos (Custos Operacionais)

1. Novas tabelas:
   - employment_configs: vínculos/configurações de emprego formal (100% personalizáveis:
     empresa, cargo, salário-base, adicional noturno, hora extra, benefícios, descontos
     e escalas 12x36, 5x2, 6x1 ou personalizada).
   - payroll_entries: holerites, adiantamentos, adicional noturno, horas extras, benefícios,
     13º, férias e descontos reais vinculados a um employment_config.
   - vehicles: veículos próprios ou alugados (moto, carro ou outro), período/valor de aluguel
     e odômetro atual.
   - vehicle_costs: custos operacionais fixos e variáveis (aluguel, manutenção preventiva/corretiva,
     óleo, pneus, peças, seguro, impostos, lavagem e outros).

2. Segurança:
   - Row Level Security (RLS) ativado em TODAS as tabelas.
   - Políticas separadas para SELECT, INSERT, UPDATE e DELETE travadas em auth.uid() = user_id.
   - Grants explícitos apenas para role authenticated.

3. Integridade:
   - Trigger para atualizar employment_configs.updated_at em alterações.
   - Trigger para avançar vehicles.current_odometer_km quando um custo registrar odômetro maior.
*/

-- ============ TABELAS ============

CREATE TABLE IF NOT EXISTS public.employment_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  employer_name text NOT NULL DEFAULT '',
  role_title text NOT NULL DEFAULT '',
  base_salary numeric(12, 2) NOT NULL DEFAULT 0 CHECK (base_salary >= 0),
  night_shift_bonus numeric(12, 2) NOT NULL DEFAULT 0 CHECK (night_shift_bonus >= 0),
  overtime_rate numeric(12, 2) NOT NULL DEFAULT 0 CHECK (overtime_rate >= 0),
  benefits_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (benefits_amount >= 0),
  default_discounts numeric(12, 2) NOT NULL DEFAULT 0 CHECK (default_discounts >= 0),
  schedule_type text NOT NULL DEFAULT '12x36' CHECK (
    schedule_type IN ('12x36', '5x2', '6x1', 'custom')
  ),
  schedule_reference_date date NOT NULL DEFAULT CURRENT_DATE,
  shift_period text NOT NULL DEFAULT 'day' CHECK (shift_period IN ('day', 'night', 'mixed')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  employment_id uuid NOT NULL REFERENCES public.employment_configs(id) ON DELETE CASCADE,
  reference_month text NOT NULL CHECK (reference_month ~ '^\d{4}-\d{2}$'),
  entry_type text NOT NULL CHECK (
    entry_type IN (
      'salary',
      'advance',
      'night_bonus',
      'overtime',
      'benefit',
      'discount',
      'thirteenth',
      'vacation',
      'other'
    )
  ),
  description text NOT NULL,
  quantity numeric(10, 2) CHECK (quantity IS NULL OR quantity >= 0),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  due_date date,
  paid_date date,
  status text NOT NULL DEFAULT 'expected' CHECK (status IN ('expected', 'received', 'deducted')),
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  vehicle_type text NOT NULL DEFAULT 'motorcycle' CHECK (
    vehicle_type IN ('motorcycle', 'car', 'other')
  ),
  plate text,
  ownership_type text NOT NULL DEFAULT 'owned' CHECK (ownership_type IN ('owned', 'rented')),
  rental_period text CHECK (
    rental_period IS NULL OR rental_period IN ('daily', 'weekly', 'monthly')
  ),
  rental_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (rental_amount >= 0),
  current_odometer_km numeric(12, 2) NOT NULL DEFAULT 0 CHECK (current_odometer_km >= 0),
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicle_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  cost_type text NOT NULL CHECK (cost_type IN ('fixed', 'variable')),
  category text NOT NULL CHECK (
    category IN (
      'rental',
      'preventive_maintenance',
      'corrective_maintenance',
      'oil_change',
      'tires',
      'parts',
      'insurance',
      'tax',
      'wash',
      'other'
    )
  ),
  description text NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  odometer_km numeric(12, 2) CHECK (odometer_km IS NULL OR odometer_km >= 0),
  due_date date,
  paid_date date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ ÍNDICES ============

CREATE INDEX IF NOT EXISTS idx_employment_configs_user_id
  ON public.employment_configs (user_id);
CREATE INDEX IF NOT EXISTS idx_payroll_entries_user_month
  ON public.payroll_entries (user_id, reference_month);
CREATE INDEX IF NOT EXISTS idx_payroll_entries_employment_id
  ON public.payroll_entries (employment_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_user_id
  ON public.vehicles (user_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_costs_user_id
  ON public.vehicle_costs (user_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_costs_vehicle_date
  ON public.vehicle_costs (vehicle_id, due_date);

-- ============ TRIGGERS ============

CREATE OR REPLACE FUNCTION public.touch_employment_config_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employment_configs_updated_at ON public.employment_configs;
CREATE TRIGGER trg_employment_configs_updated_at
  BEFORE UPDATE ON public.employment_configs
  FOR EACH ROW EXECUTE FUNCTION public.touch_employment_config_updated_at();

CREATE OR REPLACE FUNCTION public.sync_vehicle_odometer_from_cost()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.odometer_km IS NOT NULL THEN
    UPDATE public.vehicles
    SET current_odometer_km = GREATEST(current_odometer_km, NEW.odometer_km)
    WHERE id = NEW.vehicle_id AND user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vehicle_costs_odometer ON public.vehicle_costs;
CREATE TRIGGER trg_vehicle_costs_odometer
  AFTER INSERT OR UPDATE OF odometer_km ON public.vehicle_costs
  FOR EACH ROW EXECUTE FUNCTION public.sync_vehicle_odometer_from_cost();

-- ============ PERMISSÕES E ROW LEVEL SECURITY ============

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.employment_configs,
  public.payroll_entries,
  public.vehicles,
  public.vehicle_costs
TO authenticated;

ALTER TABLE public.employment_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_costs ENABLE ROW LEVEL SECURITY;

-- employment_configs
DROP POLICY IF EXISTS employment_configs_select ON public.employment_configs;
DROP POLICY IF EXISTS employment_configs_insert ON public.employment_configs;
DROP POLICY IF EXISTS employment_configs_update ON public.employment_configs;
DROP POLICY IF EXISTS employment_configs_delete ON public.employment_configs;

CREATE POLICY employment_configs_select ON public.employment_configs
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY employment_configs_insert ON public.employment_configs
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY employment_configs_update ON public.employment_configs
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY employment_configs_delete ON public.employment_configs
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- payroll_entries
DROP POLICY IF EXISTS payroll_entries_select ON public.payroll_entries;
DROP POLICY IF EXISTS payroll_entries_insert ON public.payroll_entries;
DROP POLICY IF EXISTS payroll_entries_update ON public.payroll_entries;
DROP POLICY IF EXISTS payroll_entries_delete ON public.payroll_entries;

CREATE POLICY payroll_entries_select ON public.payroll_entries
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY payroll_entries_insert ON public.payroll_entries
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY payroll_entries_update ON public.payroll_entries
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY payroll_entries_delete ON public.payroll_entries
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- vehicles
DROP POLICY IF EXISTS vehicles_select ON public.vehicles;
DROP POLICY IF EXISTS vehicles_insert ON public.vehicles;
DROP POLICY IF EXISTS vehicles_update ON public.vehicles;
DROP POLICY IF EXISTS vehicles_delete ON public.vehicles;

CREATE POLICY vehicles_select ON public.vehicles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY vehicles_insert ON public.vehicles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY vehicles_update ON public.vehicles
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY vehicles_delete ON public.vehicles
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- vehicle_costs
DROP POLICY IF EXISTS vehicle_costs_select ON public.vehicle_costs;
DROP POLICY IF EXISTS vehicle_costs_insert ON public.vehicle_costs;
DROP POLICY IF EXISTS vehicle_costs_update ON public.vehicle_costs;
DROP POLICY IF EXISTS vehicle_costs_delete ON public.vehicle_costs;

CREATE POLICY vehicle_costs_select ON public.vehicle_costs
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY vehicle_costs_insert ON public.vehicle_costs
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY vehicle_costs_update ON public.vehicle_costs
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY vehicle_costs_delete ON public.vehicle_costs
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
