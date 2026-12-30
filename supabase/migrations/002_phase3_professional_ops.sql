/*
# Fase 3 — Operação Profissional (Motocicleta, Combustível Inteligente, Entregas iFood/99)

1. Novas tabelas:
   - motorcycles: motos próprias ou alugadas (com período/valor de aluguel e odômetro atual).
   - motorcycle_costs: custos fixos e variáveis da moto (exceto combustível).
   - fuel_entries: abastecimentos para cálculo real de km/L e custo por km.
   - delivery_shifts: jornada do dia que agrupa uma ou mais plataformas (evita duplicidade de custos).
   - delivery_platform_entries: lançamento individual por plataforma (iFood, 99, outra) dentro da jornada.

2. Segurança:
   - Row Level Security (RLS) ativado em TODAS as tabelas.
   - Políticas separadas para SELECT, INSERT, UPDATE e DELETE travadas em auth.uid() = user_id.
   - Grants explícitos apenas para role authenticated.

3. Integridade:
   - Trigger para atualizar motorcycles.current_odometer_km quando um abastecimento ou custo
     registrar um odômetro maior do que o atual.
*/

-- ============ TABELAS ============

CREATE TABLE IF NOT EXISTS public.motorcycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  plate text,
  ownership_type text NOT NULL DEFAULT 'owned' CHECK (ownership_type IN ('rented', 'owned')),
  rental_period text CHECK (rental_period IS NULL OR rental_period IN ('weekly', 'monthly')),
  rental_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (rental_amount >= 0),
  current_odometer_km numeric(12, 2) NOT NULL DEFAULT 0 CHECK (current_odometer_km >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.motorcycle_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  motorcycle_id uuid NOT NULL REFERENCES public.motorcycles(id) ON DELETE CASCADE,
  cost_type text NOT NULL CHECK (cost_type IN ('fixed', 'variable')),
  category text NOT NULL CHECK (
    category IN (
      'rental',
      'oil_change',
      'tires',
      'parts',
      'preventive_maintenance',
      'corrective_maintenance',
      'other'
    )
  ),
  description text NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  due_date date,
  paid_date date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  odometer_km numeric(12, 2) CHECK (odometer_km IS NULL OR odometer_km >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.fuel_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  motorcycle_id uuid NOT NULL REFERENCES public.motorcycles(id) ON DELETE CASCADE,
  fueled_at date NOT NULL DEFAULT CURRENT_DATE,
  liters numeric(10, 3) NOT NULL CHECK (liters > 0),
  price_per_liter numeric(10, 3) NOT NULL CHECK (price_per_liter > 0),
  total_amount numeric(12, 2) NOT NULL CHECK (total_amount > 0),
  odometer_km numeric(12, 2) NOT NULL CHECK (odometer_km > 0),
  full_tank boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.delivery_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  motorcycle_id uuid REFERENCES public.motorcycles(id) ON DELETE SET NULL,
  shift_date date NOT NULL DEFAULT CURRENT_DATE,
  total_km numeric(10, 2) NOT NULL DEFAULT 0 CHECK (total_km >= 0),
  shared_fuel_cost numeric(12, 2) NOT NULL DEFAULT 0 CHECK (shared_fuel_cost >= 0),
  shared_fixed_cost numeric(12, 2) NOT NULL DEFAULT 0 CHECK (shared_fixed_cost >= 0),
  cost_allocation_method text NOT NULL DEFAULT 'proportional_km' CHECK (
    cost_allocation_method IN ('proportional_km', 'proportional_hours', 'equal_split')
  ),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.delivery_platform_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  shift_id uuid NOT NULL REFERENCES public.delivery_shifts(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('ifood', '99', 'other')),
  start_time time,
  end_time time,
  worked_hours numeric(8, 2) NOT NULL DEFAULT 0 CHECK (worked_hours >= 0),
  deliveries_count integer NOT NULL DEFAULT 0 CHECK (deliveries_count >= 0),
  km_driven numeric(10, 2) NOT NULL DEFAULT 0 CHECK (km_driven >= 0),
  base_earnings numeric(12, 2) NOT NULL DEFAULT 0 CHECK (base_earnings >= 0),
  bonus_incentives numeric(12, 2) NOT NULL DEFAULT 0 CHECK (bonus_incentives >= 0),
  tips numeric(12, 2) NOT NULL DEFAULT 0 CHECK (tips >= 0),
  amount_received numeric(12, 2) NOT NULL DEFAULT 0 CHECK (amount_received >= 0),
  amount_pending numeric(12, 2) NOT NULL DEFAULT 0 CHECK (amount_pending >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('received', 'partial', 'pending')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ ÍNDICES ============

CREATE INDEX IF NOT EXISTS idx_motorcycles_user_id ON public.motorcycles (user_id);
CREATE INDEX IF NOT EXISTS idx_motorcycle_costs_user_id ON public.motorcycle_costs (user_id);
CREATE INDEX IF NOT EXISTS idx_motorcycle_costs_motorcycle_id ON public.motorcycle_costs (motorcycle_id);
CREATE INDEX IF NOT EXISTS idx_fuel_entries_user_id ON public.fuel_entries (user_id);
CREATE INDEX IF NOT EXISTS idx_fuel_entries_motorcycle_date ON public.fuel_entries (motorcycle_id, fueled_at);
CREATE INDEX IF NOT EXISTS idx_delivery_shifts_user_date ON public.delivery_shifts (user_id, shift_date);
CREATE INDEX IF NOT EXISTS idx_delivery_platform_entries_user_id ON public.delivery_platform_entries (user_id);
CREATE INDEX IF NOT EXISTS idx_delivery_platform_entries_shift_id ON public.delivery_platform_entries (shift_id);

-- ============ RLS ============

ALTER TABLE public.motorcycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motorcycle_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_platform_entries ENABLE ROW LEVEL SECURITY;

-- ============ GRANTS ============

GRANT SELECT, INSERT, UPDATE, DELETE ON public.motorcycles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.motorcycle_costs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fuel_entries TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_shifts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_platform_entries TO authenticated;

-- ============ POLÍTICAS: motorcycles ============

DROP POLICY IF EXISTS "Users can view own motorcycles" ON public.motorcycles;
CREATE POLICY "Users can view own motorcycles" ON public.motorcycles FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own motorcycles" ON public.motorcycles;
CREATE POLICY "Users can insert own motorcycles" ON public.motorcycles FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own motorcycles" ON public.motorcycles;
CREATE POLICY "Users can update own motorcycles" ON public.motorcycles FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own motorcycles" ON public.motorcycles;
CREATE POLICY "Users can delete own motorcycles" ON public.motorcycles FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ============ POLÍTICAS: motorcycle_costs ============

DROP POLICY IF EXISTS "Users can view own motorcycle_costs" ON public.motorcycle_costs;
CREATE POLICY "Users can view own motorcycle_costs" ON public.motorcycle_costs FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own motorcycle_costs" ON public.motorcycle_costs;
CREATE POLICY "Users can insert own motorcycle_costs" ON public.motorcycle_costs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own motorcycle_costs" ON public.motorcycle_costs;
CREATE POLICY "Users can update own motorcycle_costs" ON public.motorcycle_costs FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own motorcycle_costs" ON public.motorcycle_costs;
CREATE POLICY "Users can delete own motorcycle_costs" ON public.motorcycle_costs FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ============ POLÍTICAS: fuel_entries ============

DROP POLICY IF EXISTS "Users can view own fuel_entries" ON public.fuel_entries;
CREATE POLICY "Users can view own fuel_entries" ON public.fuel_entries FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own fuel_entries" ON public.fuel_entries;
CREATE POLICY "Users can insert own fuel_entries" ON public.fuel_entries FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own fuel_entries" ON public.fuel_entries;
CREATE POLICY "Users can update own fuel_entries" ON public.fuel_entries FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own fuel_entries" ON public.fuel_entries;
CREATE POLICY "Users can delete own fuel_entries" ON public.fuel_entries FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ============ POLÍTICAS: delivery_shifts ============

DROP POLICY IF EXISTS "Users can view own delivery_shifts" ON public.delivery_shifts;
CREATE POLICY "Users can view own delivery_shifts" ON public.delivery_shifts FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own delivery_shifts" ON public.delivery_shifts;
CREATE POLICY "Users can insert own delivery_shifts" ON public.delivery_shifts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own delivery_shifts" ON public.delivery_shifts;
CREATE POLICY "Users can update own delivery_shifts" ON public.delivery_shifts FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own delivery_shifts" ON public.delivery_shifts;
CREATE POLICY "Users can delete own delivery_shifts" ON public.delivery_shifts FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ============ POLÍTICAS: delivery_platform_entries ============

DROP POLICY IF EXISTS "Users can view own delivery_platform_entries" ON public.delivery_platform_entries;
CREATE POLICY "Users can view own delivery_platform_entries" ON public.delivery_platform_entries FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own delivery_platform_entries" ON public.delivery_platform_entries;
CREATE POLICY "Users can insert own delivery_platform_entries" ON public.delivery_platform_entries FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own delivery_platform_entries" ON public.delivery_platform_entries;
CREATE POLICY "Users can update own delivery_platform_entries" ON public.delivery_platform_entries FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own delivery_platform_entries" ON public.delivery_platform_entries;
CREATE POLICY "Users can delete own delivery_platform_entries" ON public.delivery_platform_entries FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ============ GATILHO: atualizar odômetro da moto ============

CREATE OR REPLACE FUNCTION public.sync_motorcycle_odometer() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.motorcycle_id IS NOT NULL AND NEW.odometer_km IS NOT NULL AND NEW.odometer_km > 0 THEN
    UPDATE public.motorcycles
    SET current_odometer_km = GREATEST(current_odometer_km, NEW.odometer_km)
    WHERE id = NEW.motorcycle_id AND user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fuel_entries_sync_odometer ON public.fuel_entries;
CREATE TRIGGER trg_fuel_entries_sync_odometer
AFTER INSERT OR UPDATE OF odometer_km ON public.fuel_entries
FOR EACH ROW EXECUTE FUNCTION public.sync_motorcycle_odometer();

DROP TRIGGER IF EXISTS trg_motorcycle_costs_sync_odometer ON public.motorcycle_costs;
CREATE TRIGGER trg_motorcycle_costs_sync_odometer
AFTER INSERT OR UPDATE OF odometer_km ON public.motorcycle_costs
FOR EACH ROW EXECUTE FUNCTION public.sync_motorcycle_odometer();

REVOKE EXECUTE ON FUNCTION public.sync_motorcycle_odometer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_motorcycle_odometer() TO authenticated;
