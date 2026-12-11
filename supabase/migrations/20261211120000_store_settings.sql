-- =============================================================================
-- Empoeirar — chave de vendas online (pausa do checkout).
--
-- POR QUE NO BANCO (e não numa variável de ambiente): na Vercel, mudar uma
-- variável só vale depois de um novo deploy. Aqui o admin liga e desliga na
-- hora, pela tela /admin/loja, e a chave não depende da conta da Vercel.
--
-- ONDE A REGRA VALE: num trigger BEFORE INSERT em customer_order. Assim nenhum
-- caminho cria pedido com as vendas pausadas: nem o checkout do site, nem uma
-- chamada direta ao create_order pelo PostgREST com a chave anon. O Next também
-- confere antes (mensagem amigável e nenhuma cotação de frete à toa), mas a
-- garantia é esta.
--
-- Pausar não mexe em pedidos que já existem. O pagamento deles é barrado no
-- startPayment (servidor), pela mesma chave.
--
-- Começa PAUSADO: o Mercado Pago ainda está na conta de teste.
-- =============================================================================

create table public.store_settings (
  id            int primary key default 1 check (id = 1),
  sales_enabled boolean not null default false,
  updated_at    timestamptz not null default now()
);

comment on table public.store_settings is
  'Configuração da loja. Linha única (id = 1). sales_enabled = false pausa pedidos e pagamentos.';

create trigger store_settings_set_updated_at
  before update on public.store_settings
  for each row
  execute function public.set_updated_at();

insert into public.store_settings (id, sales_enabled) values (1, false);

-- -----------------------------------------------------------------------------
-- RLS. Leitura pública (o site precisa saber se mostra o aviso; não é segredo).
-- Escrita só admin, e só da coluna sales_enabled.
-- -----------------------------------------------------------------------------
alter table public.store_settings enable row level security;

revoke all on public.store_settings from anon, authenticated;
grant select on public.store_settings to anon, authenticated;
grant update (sales_enabled) on public.store_settings to authenticated;

create policy "store_settings_select_public"
  on public.store_settings for select
  to anon, authenticated
  using (true);

create policy "store_settings_update_admin"
  on public.store_settings for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- Guarda: nenhum pedido novo com as vendas pausadas.
-- Fail-closed: sem a linha de configuração, trata como pausado.
-- A exceção desfaz a transação inteira do create_order (inclusive a reserva
-- de cupom), então não sobra nada pela metade.
-- -----------------------------------------------------------------------------
create function public.require_sales_enabled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(
    (select s.sales_enabled from public.store_settings s where s.id = 1),
    false
  ) then
    raise exception 'sales_disabled' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.require_sales_enabled() from public, anon, authenticated;

create trigger customer_order_require_sales_enabled
  before insert on public.customer_order
  for each row
  execute function public.require_sales_enabled();
