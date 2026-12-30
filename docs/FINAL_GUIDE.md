# Meu Capital — Guia Final e Publicação

Aplicativo financeiro pessoal e profissional (**single-user**, **mobile-first**, **PWA instalável no Android**) construído com React, TypeScript, Vite e Supabase.

---

## 1. Arquitetura e resumo das 8 fases

- **Fase 1 — Fundação visual:** identidade grafite e verde esmeralda, 8 páginas principais, navegação lateral (desktop) e barra inferior (mobile).
- **Fase 2 — Segurança e base financeira:** autenticação via Supabase Auth, proteção de rotas privadas, políticas RLS (`auth.uid() = user_id`), perfis, contas e metas base.
- **Fase 3 — Operação profissional (entregas):** motocicletas, custos operacionais, combustível inteligente (km/L e custo/km reais), jornadas iFood/99 e motor de **Lucro Verdadeiro** com rateio sem duplicidade.
- **Fase 4 — Financeiro pessoal e consolidado:** categorias, receitas e despesas, transferências entre contas (que não distorcem receitas/despesas), dívidas, pagamentos, planejamento mensal e visão consolidada.
- **Fase 5 — Emprego formal e veículos:** vínculos e escalas personalizáveis (12×36, 5×2, 6×1, customizada), holerites/eventos, adicional noturno, descontos e gestão de veículos e custos.
- **Fase 6 — Planejamento financeiro:** metas e reservas personalizáveis (`financial_goals`), planejamento orçamentário mensal/anual, reserva de emergência, dívidas e simulador de cenários.
- **Fase 7 — Relatórios e inteligência:** motor puro de indicadores (`src/lib/analytics.ts`), gráficos interativos, comparativos mensais, evolução patrimonial, rentabilidade por fonte, alertas automáticos com dados reais, exportação CSV segura e impressão/PDF.
- **Fase 8 — Finalização e publicação:** ErrorBoundary global, revisão de segurança e auditoria SQL somente leitura, PWA leve instalável no Android (`manifest.webmanifest`, ícones `192`/`512`/`maskable`, `sw.js` sem cache offline complexo), botão **Instalar no celular** e **Backup/Restauração completo em JSON**.

### Principais diretórios

```text
public/
  manifest.webmanifest        # Configuração do PWA instalável
  sw.js                       # Service worker leve (pass-through de rede)
  pwa-192x192.png             # Ícone padrão 192x192
  pwa-512x512.png             # Ícone padrão 512x512
  pwa-maskable-512x512.png    # Ícone maskable com safe-zone para Android
  apple-touch-icon.png        # Ícone 180x180 para iOS
src/
  components/
    auth/                     # Login e proteção de rotas privadas
    layout/                   # AppShell (sidebar, topbar e barra mobile)
    phase4/ .. phase8/        # Módulos reais por fase
    shared/                   # ErrorBoundary e elementos compartilhados
  hooks/
    use-pwa-install.ts        # Evento beforeinstallprompt e detecção standalone
  lib/
    analytics.ts              # Motor de relatórios e exportação CSV
    backup.ts                 # Exportação, validação e restauração JSON
    deliveryMetrics.ts        # Lucro Verdadeiro e combustível inteligente
    supabase.ts               # Validação segura de URL/anon key
supabase/migrations/
  001_phase2_foundation.sql
  002_phase3_professional_ops.sql
  003_phase4_personal_and_job.sql
  004_phase5_employment_and_vehicles.sql
  005_phase6_financial_planning.sql
  006_phase8_security_audit.sql  # Auditoria somente leitura (RLS e políticas)
```

---

## 2. Variáveis de ambiente

Copie `.env.example` para `.env` e preencha apenas as duas chaves **públicas** do Supabase:

```env
VITE_SUPABASE_URL="https://SEU-PROJETO.supabase.co"
VITE_SUPABASE_ANON_KEY="SUA-CHAVE-ANON-PUBLICA"
```

> **Importante:** nunca coloque `service_role`, `sb_secret_` ou `sbp_` no frontend nem em variáveis com prefixo `VITE_`.

---

## 3. Passo a passo para publicar

### A. Preparar o Supabase

1. No painel do Supabase, abra o **SQL Editor**.
2. Execute, na ordem, as migrations que ainda não foram aplicadas (`001` a `005`).
3. Execute `supabase/migrations/006_phase8_security_audit.sql` (somente leitura) e confirme que todas as tabelas aplicadas mostram **`OK`** / **`APLICADA + RLS ATIVO`**.

### B. Publicar o frontend (escolha uma opção)

- **Vercel:**
  1. Importe o repositório no painel da Vercel.
  2. Framework: **Vite** | Build Command: `npm run build` | Output Directory: `dist`.
  3. Adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` em **Settings → Environment Variables**.
  4. Clique em **Deploy**.

- **Netlify:**
  1. Importe o repositório no Netlify.
  2. Build command: `npm run build` | Publish directory: `dist`.
  3. Adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` em **Site settings → Environment variables**.
  4. Adicione um redirecionamento SPA em `public/_redirects` se ainda não existir (`/* /index.html 200`).
  5. Faça o deploy.

- **Lovable / hospedagem integrada:**
  1. Garanta que `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` estejam configuradas no ambiente publicado.
  2. Clique em **Publish / Deploy**.

### C. Configurar URLs no Supabase Auth

1. No Supabase, acesse **Authentication → URL Configuration**.
2. Defina **Site URL** com o endereço final publicado (ex.: `https://meu-capital.vercel.app`).
3. Em **Redirect URLs**, adicione:
   - `https://SEU-DOMINIO/*`
   - `http://localhost:3000/*` (apenas para testes locais)

---

## 4. Como instalar o Meu Capital no Android (Chrome)

1. Abra o endereço publicado (com **HTTPS**) no **Google Chrome** do celular.
2. Faça login na sua conta.
3. Você pode instalar de duas formas:
   - **Pelo app:** abra **Configurações → Instalar no celular** e toque em **Instalar no celular**.
   - **Pelo Chrome:** toque nos **três pontos (⋮)** → **Instalar app** (ou **Adicionar à tela inicial**) → confirme em **Instalar**.
4. O ícone grafite e verde esmeralda aparecerá na sua tela inicial e abrirá em tela cheia (`standalone`).

---

## 5. Rotina recomendada de backup mensal

1. No último dia (ou primeiro dia útil) de cada mês, acesse **Configurações → Backup e Dados**.
2. Clique em **Exportar Backup Completo (JSON)**.
3. Salve o arquivo `meu-capital-backup-AAAA-MM-DD-HHmm.json` em uma pasta privada no **Google Drive** ou em outro armazenamento seguro.
4. Opcionalmente, acesse **Relatórios** e exporte o **CSV** ou gere o **PDF** (via imprimir) do mês fechado.
5. Para restaurar em caso de necessidade, use **Importar / Restaurar Backup**, confira o resumo exibido e mantenha a opção **Ignorar existentes** para nunca duplicar nem sobrescrever registros sem querer.

---

## 6. Checklist final antes de usar no dia a dia

- [ ] Migrations `001` a `005` aplicadas no Supabase.
- [ ] Auditoria `006_phase8_security_audit.sql` revisada (zero tabelas sem RLS).
- [ ] Somente `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` configuradas no ambiente publicado.
- [ ] Site URL e Redirect URLs configuradas no Supabase Auth.
- [ ] App publicado em HTTPS e abrindo corretamente no celular.
- [ ] Meu Capital instalado na tela inicial do Android via Chrome.
- [ ] Primeiro backup JSON exportado e salvo em local seguro.
