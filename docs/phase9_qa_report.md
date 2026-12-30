# Meu Capital — Relatório Final de QA (Fase 9)

**Data da auditoria:** 30/12/2026  
**Escopo:** Revisão de código, tipos TypeScript, build de produção, migrations SQL/RLS, regras de negócio e cálculos, segurança frontend, responsividade mobile (360 px) e PWA instalável.

> **Transparência sobre o que foi e não foi testado ao vivo:**  
> Sem credenciais de login fornecidas neste ambiente, os fluxos internos autenticados (CRUD real no Supabase, persistência após F5 e captura visual logada) foram auditados por inspeção estática de código, cruzamento SQL × API e **50 testes automatizados** (unitários e integrados). A validação real no navegador foi executada nas **8 rotas** sem sessão, confirmando bloqueio de acesso, zero overflow horizontal em 360×780 e zero erros/avisos no console.

---

## 1. Status por módulo

| Módulo | Status | Observação honesta |
| --- | --- | --- |
| Build, TypeScript e linting | **OK** | `tsc --noEmit` (0 erros) e `npm run build` concluídos sem falhas. |
| Auth, sessão e bloqueio de rotas | **OK** | `RequireAuth` exibe a tela de login em todas as 8 rotas sem sessão (evita flash de dados privados). Não redireciona a URL para `/login` — mantém a rota pedida para retorno imediato após o login. |
| Banco de dados & RLS (`001`–`005`) | **OK** | 25/25 tabelas têm `ENABLE ROW LEVEL SECURITY` e políticas explícitas de `SELECT`, `INSERT`, `UPDATE` e `DELETE` travadas em `auth.uid() = user_id` (ou `auth.uid() = id` em `profiles`). Nenhuma divergência de nome de tabela ou `.order()` entre migrations e APIs. |
| Segredos e segurança frontend | **OK** | Apenas `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no frontend; zero `service_role`, `sb_secret_`, `sbp_`, `eval` ou `dangerouslySetInnerHTML` com dados do usuário (o único uso existente é o helper interno do componente UI `chart.tsx`). |
| Dashboard (`consolidated-overview.tsx`) | **Corrigido** | Alinhado 100% com Relatórios (regime de caixa `paid_date \|\| due_date`, prioridade para `payroll_entries` Fase 5, inclusão de `vehicle_costs` pagos e aportes Fase 6 sem dupla contagem). |
| Financeiro pessoal (`personalFinance.ts`) | **Corrigido** | `entry_type === "advance"` passou a ser tratado como dedução em `computeCommittedVsAvailable`, igual às Fases 5 e 7. |
| Transferências entre contas | **Corrigido / Pendente SQL** | Criada migration idempotente `007_phase9_transfer_balance_sync.sql` com trigger atômica para atualizar `accounts.current_balance` em `INSERT`/`UPDATE`/`DELETE`. **Pendente:** executar `007` no SQL Editor do Supabase. |
| Entregas iFood/99 & Lucro Verdadeiro | **OK** | Múltiplas jornadas no mesmo dia, rateio exato em centavos sem duplicidade e retorno `null` quando horas/km são zero (sem divisão por zero). |
| Combustível inteligente | **OK** | Retorna `null` em `avgKmPerLiter` e `costPerKm` quando há menos de 2 abastecimentos válidos com odômetro crescente. |
| Emprego formal & escalas | **OK** | Projeções `12x36`, `5x2`, `6x1` e `custom` validadas em UTC; bruto, adiantamentos, descontos e líquido consistentes. |
| Metas, reservas e dívidas | **OK** | Triggers SQL recalculam `current_amount` e `remaining_balance` automaticamente; meta só vira `'completed'` com `current_amount >= target_amount` e dívida só vira `'paid_off'` ao zerar. |
| Relatórios e inteligência (`analytics.ts`) | **Corrigido** | `scopeSplit.professionalExpenses` agora inclui `vehicle_costs` pagos, fechando exatamente com `totals.expenses + totals.operatingCosts`. CSV protegido contra formula injection + BOM UTF-8. |
| Backup e restauração JSON (`backup.ts`) | **Corrigido** | Corrigido `onConflict` das 3 tabelas com restrição única não-`id` (`employment_settings`, `monthly_plans` e `budget_plans`) e remoção de `id` no upsert composto para evitar erro de chave duplicada. |
| UI Mobile & PWA (Android) | **OK** | `manifest.webmanifest`, `sw.js` leve e ícones (`192`, `512`, `maskable`, `apple-touch-icon`) servidos com `200 OK`; zero overflow em 360×780; campos inteiros com `inputMode="numeric"` e monetários com `inputMode="decimal"`. |
| CRUD real logado + F5 | **Pendente teste manual** | Requer execução com conta autenticada e migrations `002`–`005` + `007` aplicadas no Supabase (veja checklist de 10 minutos abaixo). |

---

## 2. Bugs encontrados e corrigidos na Fase 9

1. **Inconsistência interna em Relatórios (`src/lib/analytics.ts`):**  
   `scopeSplit.professionalExpenses` não somava `periodVehicleCostsTotal` (custos pagos de veículos da Fase 5), enquanto `monthlySeries`, `totals.operatingCosts` e `expensesByCategory` já somavam.  
   **Correção:** `periodVehicleCostsTotal` passou a ser somado em `scopeSplit.professionalExpenses`, garantindo igualdade exata com os totais.

2. **Divergência entre Dashboard e Relatórios (`src/components/phase4/consolidated-overview.tsx`):**  
   O Dashboard filtrava transações apenas por `due_date`, lia apenas `employment_entries` (Fase 4), ignorava `vehicle_costs` pagos (Fase 5) e lia aportes apenas da Fase 2 (`goal_contributions`).  
   **Correção:** Alinhado com Relatórios — filtra por `paid_date || due_date`, prioriza `payroll_entries` (com fallback para `employment_entries`), soma `vehicle_costs` pagos e prioriza `financial_goal_contributions` (com fallback para `goal_contributions`, sem duplicar).

3. **Tratamento divergente de adiantamento salarial (`src/lib/personalFinance.ts`):**  
   `computeCommittedVsAvailable` somava `entry_type === "advance"` como receita, enquanto `employmentAndVehicles.ts` (Fase 5) e `analytics.ts` (Fase 7) o tratam como dedução (`advance` + `discount`).  
   **Correção:** Padronizado como dedução em `src/lib/personalFinance.ts` com novo teste de regressão.

4. **Transferências não atualizavam saldo real das contas (`supabase/migrations/007_phase9_transfer_balance_sync.sql`):**  
   A tabela `public.account_transfers` registrava transferências corretamente (sem distorcer receitas/despesas), porém não havia trigger para debitar a conta de origem e creditar a de destino em `public.accounts.current_balance`.  
   **Correção:** Criada trigger atômica `sync_accounts_on_transfer` (converte reais × 100 para centavos, valida saldo suficiente e reverte corretamente em `DELETE`/`UPDATE`). **Ação necessária:** execute `007_phase9_transfer_balance_sync.sql` no SQL Editor do Supabase.

5. **Conflito de `onConflict` na restauração de backup (`src/lib/backup.ts`):**  
   Restaurar um backup em um banco que já possuísse linhas em `employment_settings`, `monthly_plans` ou `budget_plans` com outro `id` falharia por violar a constraint `UNIQUE` composta/`user_id`.  
   **Correção:** Configuradas as colunas exatas (`user_id`, `user_id,reference_month` e `user_id,period_type,reference_period`), omitindo `id` apenas no modo `upsert` dessas 3 tabelas.

6. **Erros de tipo introduzidos durante as correções (detectados pelo `tsc --noEmit`):**  
   Chamada `fetchPayrollEntries(selectedMonth)` ajustada para `fetchPayrollEntries({ referenceMonth: selectedMonth })` e tipagem explícita de `Record<string, unknown>` ao remover `id` no `backup.ts`.

---

## 3. Comandos e resultados executados

- **Checagem de tipos (`tsc --noEmit`):** `exit 0` — **0 erros**.
- **Build de produção (`npm run build` / `compile_applet`):** sucesso — compilação concluída.
- **Testes unitários e integrados (`npx --yes tsx --test ...`):** **50/50 aprovados** (`15 suítes`, `0 falhas`), incluindo 3 novos testes de regressão da Fase 9 (múltiplas jornadas no mesmo dia + divisão por zero, `scopeSplit` com `vehicle_costs` pagos e consistência de `advance`).
- **Varredura de segurança/código:** zero `service_role`/`sb_secret_`/`sbp_`, zero `TODO`/`FIXME`/`@ts-ignore`, zero `console.log`, zero `any` no código autoral (apenas no arquivo gerado `src/routeTree.gen.ts`), zero `useEffect` com risco de loop infinito.
- **Validação de rotas em navegador (Chromium 360×780):** todas as 8 rotas (`/`, `/financeiro`, `/trabalho`, `/veiculos`, `/contas-cartoes`, `/metas`, `/relatorios`, `/configuracoes`) retornaram tela de login (bloqueio ativo), título correto, `overflowX: false` e **0 erros / 0 avisos** no console.

---

## 4. Checklist de 10 minutos no celular antes de usar com dinheiro real

1. **Banco de dados (2 min):** No SQL Editor do Supabase, aplique as migrations `002` a `005` (se ainda não aplicou) e a nova **`007_phase9_transfer_balance_sync.sql`**. Em seguida, rode **`006_phase8_security_audit.sql`** e confirme `APLICADA + RLS ATIVO` em todas as 25 tabelas.
2. **Instalação PWA (1 min):** Abra o app publicado (HTTPS) no Chrome do Android, faça login, acesse **Configurações → Instalar no celular** e adicione à tela inicial. Confirme abertura em tela cheia com ícone grafite e esmeralda.
3. **Contas e transferência (2 min):** Crie 2 contas de teste (ex.: Banco `R$ 100,00` e Espécie `R$ 0,00`), transfira `R$ 30,00`, dê F5 e confirme: saldos atualizados (`R$ 70,00` e `R$ 30,00`) e **Receitas/Despesas inalteradas** em Dashboard e Relatórios. Depois exclua a transferência de teste e confirme o estorno.
4. **Entregas e combustível (2 min):** Cadastre 1 moto, 2 abastecimentos com odômetro crescente (confira cálculo real de km/L) e 1 jornada com 2 plataformas (iFood + 99) e custo compartilhado. Confira que a soma rateada bate exatamente com o custo da jornada.
5. **Metas e dívidas (1 min):** Crie 1 meta, faça um aporte e confirme que **não** aparece como despesa no Dashboard/Relatórios; atinja o alvo e confirme status concluído.
6. **Relatórios, CSV e Backup (2 min):** Em **Relatórios**, compare o resultado do mês com o **Dashboard** (devem bater). Exporte 1 CSV e abra **Configurações → Backup e Dados → Exportar Backup Completo (JSON)**. Guarde esse primeiro arquivo em local seguro e apague eventuais registros de teste.
