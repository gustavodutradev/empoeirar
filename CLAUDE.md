# Empoeirar — instruções para o Claude

Loja virtual da Empoeirar (moldes e ferramentas de MDF para ceramistas), em produção em https://empoeirar.com.br. O dono do negócio é o Jane; o Gustavo é o único desenvolvedor e não tem revisor. **Segurança e boas práticas de back, front e banco são a prioridade número um.**

Responda em português.

## Regras do Gustavo (obrigatórias)

- **Não crie branch, não faça commit, não faça push.** Deixe as alterações no working tree e, ao final, proponha: nome da branch, mensagem de commit (Conventional Commits em português, ex.: `feat(loja): ...`, `fix(home): ...`) e a lista de arquivos de cada commit. Ele versiona.
- **Não execute nada contra produção:** nada de `supabase db push`, `supabase link`, chamadas ao banco remoto, deploy ou comandos da Vercel. Escreva a migration; ele aplica.
- **Credenciais de produção do Mercado Pago ficam sempre por último.** Deixe todo o resto pronto; a troca e os testes de ponta a ponta acontecem juntos, no fim. Não proponha antecipar isso.
- **A loja está pausada** (`store_settings.sales_enabled = false`) até essa troca. Não mude isso.
- Seja parceiro técnico, não assistente que concorda: discorde quando houver motivo técnico.
- Ao entregar uma solução: explique o **porquê** das decisões, destaque 1–2 conceitos que valem estudar e aponte o **trecho exato** alterado.
- Apresente mais de uma abordagem só quando houver trade-off real; em problema simples, vá direto.
- Ao final de qualquer código relevante, inclua **"⚠️ Revisão de Segurança"**: (a) riscos mitigados, (b) riscos residuais antes de produção, (c) trade-offs assumidos.
- Se ele pedir algo inseguro, atenda se fizer sentido para protótipo, mas sinalize o risco explicitamente.

## Stack

Next.js 16 (App Router, Server Components, Server Actions) · React 19 · TypeScript · Tailwind CSS v4 · shadcn/ui (Radix) · Supabase (Postgres, Auth por código OTP, Storage) · Mercado Pago Checkout Pro · Melhor Envio · Nodemailer (SMTP) · Zod · Zustand (carrinho) · Vitest · Biome · lefthook · pnpm · Vercel (plano Pro, equipe do Jane).

## Comandos

```bash
pnpm dev          # servidor local
pnpm test         # Vitest (TZ=UTC forçado no vitest.config.mts, igual à Vercel)
pnpm typecheck    # tsc --noEmit
pnpm check        # biome check --write
pnpm build        # build de produção
```

Antes de dizer que terminou: rode `pnpm test`, `pnpm typecheck`, `pnpm exec biome check .` e, se mexeu em rota, config ou página, `pnpm build`.

Hooks (lefthook): pre-commit roda secretlint e Biome nos arquivos staged; pre-push roda typecheck e testes.

## Estrutura

- `src/app/` — rotas. Vitrine, `checkout`, `carrinho`, `pedido/[id]`, `conta`, `cupom/ativar`, `admin/*`, `api/` (webhook do Mercado Pago, cron, health, CEP).
- `src/lib/` — regras de negócio por domínio (`checkout`, `payments`, `coupons`, `shipping`, `store`, `admin`, `email`, `monitoring`, `security`...). Funções puras ficam separadas das que acessam rede ou banco, e têm teste ao lado (`*.test.ts`).
- `src/components/site/` — componentes do site; `src/components/ui/` — shadcn.
- `src/env.ts` — variáveis de ambiente validadas com Zod (`@t3-oss/env-nextjs`).
- `supabase/migrations/` — schema, RLS e funções. `supabase/seed.sql` — dados locais.

## Convenções

- Fins de linha **LF** (`.gitattributes`). Não converta arquivos para CRLF.
- Comentários e textos de interface em português.
- Regra de negócio nova: função pura em `src/lib/<domínio>/`, com teste Vitest ao lado. Quem chama rede/banco fica em outro arquivo (ex.: `sales-pause.ts` puro e `sales-server.ts` com `import "server-only"`).
- Datas exibidas usam `timeZone: "America/Sao_Paulo"` (`src/lib/format.ts`); o servidor roda em UTC.
- Dinheiro em centavos (`int`); percentuais em basis points (300 = 3%).
- Textos de configuração editáveis pelo Jane vão para o banco com tela no admin, não para o código (ex.: entrega local, cupons, pausa das vendas).
- `public/produtos/` está no `.gitignore` (pasta de testes antiga): nada ali chega à Vercel. Imagens fixas do site vão em `public/` fora dessa pasta; fotos de produto vão para o bucket `produtos` do Supabase.

## Segurança — protocolo obrigatório

Aplique por padrão, sem precisar pedir (OWASP Top 10 / CWE Top 25):

- **Fronteira de confiança no servidor.** Server Action/rota: `getUser()` → rate limit (`allowRequest`) → Zod em todo input → lógica. Validação no cliente é só UX.
- **Autorização = dono do recurso** (anti-IDOR/BOLA). Leitura e escrita do cliente passam pela **RLS**; admin confere `is_admin()` no banco (`requireAdmin`).
- **Nunca confie em preço, frete ou desconto vindos do cliente:** o `create_order` recalcula tudo no banco; o frete é cotado de novo no servidor.
- **SQL:** sempre parametrizado (supabase-js / funções). Funções `security definer` com `set search_path = ''`, `revoke all ... from public` e `grant execute` só para quem precisa. Grants de `update` por coluna quando possível.
- **Regras críticas também no banco** (trigger/função), não só no Next: o PostgREST fica exposto com a chave anon. Ex.: `customer_order_require_sales_enabled`.
- **Fail-closed:** sem configuração ou com erro, nega (ex.: `getSalesEnabled`, `CRON_SECRET`).
- **Segredos:** só em variáveis de ambiente, marcadas como Sensitive na Vercel. Nunca hardcoded, nunca em `NEXT_PUBLIC_*`. `SUPABASE_SERVICE_ROLE_KEY` só em `src/lib/supabase/admin.ts`, que tem `import "server-only"`.
- **Comparação de segredos** em tempo constante (`timingSafeEqual` sobre hashes de tamanho fixo).
- **Webhook do Mercado Pago:** assinatura verificada; o status nunca vem do corpo ou da URL: o pagamento é consultado de novo na API.
- **Redirect:** só por `safeRedirectPath` (anti open-redirect).
- **Frontend:** sem `dangerouslySetInnerHTML` com dado externo; JSON-LD serializado com `serializeJsonLd` (escapa `<`, `>`, `&`). Links externos com `rel="noopener noreferrer"`.
- **Imagens:** `next/image` com `remotePatterns` restrito ao bucket `produtos` (evita SSRF/proxy aberto).
- **CSP** definida em `src/lib/security/csp.ts` (testada). Qualquer script, iframe ou origem nova exige ajuste lá.
- **Uploads:** tipo conferido pelo conteúdo (magic bytes), não pelo nome; tamanho limitado no servidor.
- **Erros:** mensagem genérica ao cliente; detalhe vai para `reportError`/`notifyAdmin` (`src/lib/monitoring/report.ts`).
- **Dependências:** só pacotes existentes e mantidos; avise sobre CVEs conhecidas.
- **LGPD:** não guarde dado pessoal (IP, e-mail, CPF) além do necessário; a política de privacidade precisa citar qualquer novo terceiro que receba dados.

## Banco e migrations

- Nunca edite uma migration já aplicada: crie outra em `supabase/migrations/AAAAMMDDHHMMSS_nome.sql`.
- Cabeçalho da migration explica o **porquê** (ver as existentes).
- Para mudar a assinatura de uma função, use `DROP` + `CREATE`, não `create or replace`: dois overloads confundem o PostgREST.
- Toda tabela nova: `enable row level security`, `revoke all ... from anon, authenticated` e depois só os grants e policies necessários.
- Diga sempre a ordem de deploy: em geral, **migration antes do código**.
- Para testar SQL, use um Postgres descartável com stubs mínimos (roles `anon`/`authenticated`/`service_role`, `auth.uid()`, `is_admin()`), nunca o banco remoto.

## Variáveis de ambiente (só nomes)

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `SMTP_USER`, `SMTP_PASS`, `ADMIN_ALERT_EMAIL`, `ORDER_NOTIFY_EMAIL`, `CRON_SECRET`, `COUPON_LINK_SECRET`, `MELHORENVIO_TOKEN`, `MELHORENVIO_SANDBOX`, `MELHORENVIO_FROM_CEP`. Modelo em `.env.example`. Nunca leia nem imprima o `.env.local`.

## Contexto e histórico

O histórico de decisões e o handoff mais recente ficam nos documentos do projeto "Empoeirar" no claude.ai, que o Claude Code não lê. Se precisar de uma decisão anterior, pergunte ao Gustavo em vez de supor.

Decisões já tomadas que não devem ser reabertas sem motivo novo:
- Login sem senha, por código OTP de 6 dígitos (sem link mágico; as Redirect URLs do Supabase não são usadas).
- Pausa das vendas por chave no banco (`/admin/loja`), não por variável de ambiente.
- Monitoramento próprio (`reportError`/`notifyAdmin` + UptimeRobot), sem Sentry.
- Sem captcha de terceiros no formulário de molde personalizado; a proteção será revista quando o e-mail migrar para o domínio.
- Cron diário único (`/api/cron/expire-orders`): expira pedidos e limpa a tabela `rate_limit`.
