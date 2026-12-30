-- ============================================================================
-- MEU CAPITAL — FASE 9: SINCRONIZAÇÃO ATÔMICA DE SALDOS EM TRANSFERÊNCIAS
-- ============================================================================
-- Problema identificado na auditoria de QA da Fase 9:
--   Transferências registradas em `public.account_transfers` não atualizavam
--   automaticamente `public.accounts.current_balance`.
--
-- Solução (idempotente e segura):
--   Cria uma trigger AFTER INSERT / UPDATE / DELETE em `public.account_transfers`
--   que converte o valor em reais (numeric) para centavos (bigint) e ajusta os
--   saldos das contas de origem e destino de forma atômica, sem gerar receita
--   nem despesa fictícia.
--
-- Como aplicar:
--   Execute no SQL Editor do Supabase (após 001 e 003). Não altera registros
--   existentes antes da aplicação.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.apply_account_transfer_delta(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount_reais numeric,
  p_user_id uuid,
  p_direction integer -- +1 aplica transferência, -1 estorna
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cents bigint;
  v_from_balance bigint;
  v_to_balance bigint;
BEGIN
  v_cents := ROUND(COALESCE(p_amount_reais, 0) * 100)::bigint;
  IF v_cents <= 0 THEN
    RETURN;
  END IF;

  IF p_direction = 1 THEN
    SELECT current_balance INTO v_from_balance
    FROM public.accounts
    WHERE id = p_from_account_id AND user_id = p_user_id
    FOR UPDATE;

    IF FOUND AND v_from_balance < v_cents THEN
      RAISE EXCEPTION 'Saldo insuficiente na conta de origem para realizar a transferência.';
    END IF;

    UPDATE public.accounts
    SET current_balance = current_balance - v_cents
    WHERE id = p_from_account_id AND user_id = p_user_id;

    UPDATE public.accounts
    SET current_balance = current_balance + v_cents
    WHERE id = p_to_account_id AND user_id = p_user_id;
  ELSE
    SELECT current_balance INTO v_to_balance
    FROM public.accounts
    WHERE id = p_to_account_id AND user_id = p_user_id
    FOR UPDATE;

    IF FOUND AND v_to_balance < v_cents THEN
      RAISE EXCEPTION 'Não foi possível estornar: saldo insuficiente na conta de destino.';
    END IF;

    UPDATE public.accounts
    SET current_balance = current_balance - v_cents
    WHERE id = p_to_account_id AND user_id = p_user_id;

    UPDATE public.accounts
    SET current_balance = current_balance + v_cents
    WHERE id = p_from_account_id AND user_id = p_user_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_accounts_on_transfer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.apply_account_transfer_delta(
      NEW.from_account_id,
      NEW.to_account_id,
      NEW.amount,
      NEW.user_id,
      1
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.apply_account_transfer_delta(
      OLD.from_account_id,
      OLD.to_account_id,
      OLD.amount,
      OLD.user_id,
      -1
    );
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM public.apply_account_transfer_delta(
      OLD.from_account_id,
      OLD.to_account_id,
      OLD.amount,
      OLD.user_id,
      -1
    );
    PERFORM public.apply_account_transfer_delta(
      NEW.from_account_id,
      NEW.to_account_id,
      NEW.amount,
      NEW.user_id,
      1
    );
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_account_transfers_sync_balances ON public.account_transfers;
CREATE TRIGGER trg_account_transfers_sync_balances
  AFTER INSERT OR UPDATE OR DELETE ON public.account_transfers
  FOR EACH ROW EXECUTE FUNCTION public.sync_accounts_on_transfer();

REVOKE EXECUTE ON FUNCTION public.apply_account_transfer_delta(uuid, uuid, numeric, uuid, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.sync_accounts_on_transfer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_account_transfer_delta(uuid, uuid, numeric, uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_accounts_on_transfer() TO authenticated;
