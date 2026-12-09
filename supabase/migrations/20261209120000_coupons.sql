-- =============================================================================
-- Empoeirar — cupons (Fase 1: no site, sem Instagram automático).
-- Decisões: claude/cupons-decisoes.md (projeto).
--
--   coupon_settings      linha única: teto geral de desconto.
--   coupon_campaign      uma por tipo: first_purchase | instagram_post.
--   instagram_account    perfil do Instagram (@ e, na Fase 2, o id escopado) e o
--                        vínculo com a conta do site.
--   coupon               cupom: dono, percentual, status, prazos, pedido.
--   coupon_event         trilha (emitido, upgrade, ativado, reservado, ...).
--   order_discount       desconto aplicado em cada pedido.
--   customer_order.discount_cents
--
-- Percentuais em BASIS POINTS (300 = 3%), para aceitar 2,5% sem float.
--
-- Escrita SÓ por funções (SECURITY DEFINER). Ninguém escreve nas tabelas direto.
-- Status de pedido mexe no cupom por TRIGGER (pago -> usado; cancelado sem
-- pagamento -> devolvido), então todos os caminhos (webhook, cron, cliente,
-- admin) ficam cobertos sem repetir a regra.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Configuração
-- -----------------------------------------------------------------------------
create table public.coupon_settings (
  id              int primary key default 1 check (id = 1),
  max_total_bp    int not null check (max_total_bp between 0 and 10000),
  updated_at      timestamptz not null default now()
);

insert into public.coupon_settings (id, max_total_bp) values (1, 2000);  -- 20%

create table public.coupon_campaign (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null unique check (kind in ('first_purchase', 'instagram_post')),
  name         text not null,
  active       boolean not null default true,
  -- primeira compra: percentual fixo. postagem: percentual por postagem.
  step_bp      int not null check (step_bp between 0 and 10000),
  -- teto da campanha (postagem acumula até aqui). Primeira compra: = step.
  max_bp       int not null check (max_bp between 0 and 10000),
  -- prazo para ativar o link (postagem) e prazo de uso depois de ativar.
  claim_days   int check (claim_days between 1 and 90),
  valid_days   int check (valid_days between 1 and 90),
  updated_at   timestamptz not null default now(),
  check (max_bp >= step_bp)
);

insert into public.coupon_campaign (kind, name, step_bp, max_bp, claim_days, valid_days) values
  ('first_purchase', 'Primeira compra', 500, 500, null, null),
  ('instagram_post', 'Postagem no Instagram', 300, 1500, 7, 7);

-- -----------------------------------------------------------------------------
-- 2. Perfis do Instagram
-- -----------------------------------------------------------------------------
create table public.instagram_account (
  id          uuid primary key default gen_random_uuid(),
  -- @ sem o "@", em minúsculas. Na Fase 1 é a chave (cadastro manual).
  username    text not null check (username ~ '^[a-z0-9._]{1,30}$'),
  -- id escopado à conta da Empoeirar (Fase 2, vem do webhook).
  ig_scoped_id text unique,
  user_id     uuid references auth.users (id) on delete set null,
  linked_at   timestamptz,
  created_at  timestamptz not null default now()
);

create unique index instagram_account_username_key on public.instagram_account (username);
create index instagram_account_user_idx on public.instagram_account (user_id);

-- -----------------------------------------------------------------------------
-- 3. Cupons e trilha
-- -----------------------------------------------------------------------------
create table public.coupon (
  id                 uuid primary key default gen_random_uuid(),
  campaign_id        uuid not null references public.coupon_campaign (id),
  user_id            uuid references auth.users (id) on delete cascade,
  instagram_account_id uuid references public.instagram_account (id) on delete set null,
  -- pending_claim (link enviado) | active | reserved (num pedido) | used | inactive
  -- "vencido" é calculado por prazo (coupon_effective_status), não gravado.
  status             text not null check (status in ('pending_claim', 'active', 'reserved', 'used', 'inactive')),
  percent_bp         int not null check (percent_bp between 0 and 10000),
  claim_expires_at   timestamptz,
  activated_at       timestamptz,
  expires_at         timestamptz,
  order_id           uuid references public.customer_order (id) on delete set null,
  used_at            timestamptz,
  inactivated_at     timestamptz,
  inactivated_reason text check (char_length(inactivated_reason) <= 200),
  created_at         timestamptz not null default now(),
  check (status = 'pending_claim' or user_id is not null)
);

create index coupon_user_idx on public.coupon (user_id);
create index coupon_campaign_idx on public.coupon (campaign_id, created_at desc);
create index coupon_order_idx on public.coupon (order_id);
create index coupon_ig_idx on public.coupon (instagram_account_id);

create table public.coupon_event (
  id         uuid primary key default gen_random_uuid(),
  coupon_id  uuid not null references public.coupon (id) on delete cascade,
  kind       text not null check (kind in (
               'issued', 'posted_before_claim', 'activated', 'upgraded', 'posted_at_cap',
               'merged', 'reserved', 'released', 'used', 'inactivated')),
  from_bp    int,
  to_bp      int,
  -- id do story (Fase 2) para não contar a mesma postagem duas vezes.
  ref        text,
  note       text,
  created_at timestamptz not null default now()
);

create index coupon_event_coupon_idx on public.coupon_event (coupon_id, created_at);
create unique index coupon_event_ref_key on public.coupon_event (ref) where ref is not null;

-- -----------------------------------------------------------------------------
-- 4. Desconto no pedido
-- -----------------------------------------------------------------------------
alter table public.customer_order
  add column discount_cents int not null default 0 check (discount_cents >= 0);

create table public.order_discount (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.customer_order (id) on delete cascade,
  coupon_id     uuid references public.coupon (id) on delete set null,
  kind          text not null check (kind in ('first_purchase', 'instagram_post')),
  percent_bp    int not null,
  amount_cents  int not null check (amount_cents >= 0),
  created_at    timestamptz not null default now()
);

create index order_discount_order_idx on public.order_discount (order_id);

-- -----------------------------------------------------------------------------
-- 5. RLS: leitura do próprio dono ou do admin; escrita só por funções.
-- -----------------------------------------------------------------------------
alter table public.coupon_settings   enable row level security;
alter table public.coupon_campaign   enable row level security;
alter table public.instagram_account enable row level security;
alter table public.coupon            enable row level security;
alter table public.coupon_event      enable row level security;
alter table public.order_discount    enable row level security;

revoke all on public.coupon_settings, public.coupon_campaign, public.instagram_account,
              public.coupon, public.coupon_event, public.order_discount
  from anon, authenticated;

grant select on public.coupon_settings, public.coupon_campaign to anon, authenticated;
grant select on public.instagram_account, public.coupon, public.coupon_event, public.order_discount
  to authenticated;
grant select on public.coupon_settings, public.coupon_campaign, public.instagram_account,
                public.coupon, public.coupon_event, public.order_discount
  to service_role;

create policy "coupon_settings_select" on public.coupon_settings for select
  to anon, authenticated using (true);
create policy "coupon_campaign_select" on public.coupon_campaign for select
  to anon, authenticated using (true);

create policy "instagram_account_select" on public.instagram_account for select
  to authenticated using (user_id = (select auth.uid()) or public.is_admin());

create policy "coupon_select" on public.coupon for select
  to authenticated using (user_id = (select auth.uid()) or public.is_admin());

create policy "coupon_event_select" on public.coupon_event for select
  to authenticated using (
    exists (select 1 from public.coupon c where c.id = coupon_id
             and (c.user_id = (select auth.uid()) or public.is_admin())));

create policy "order_discount_select" on public.order_discount for select
  to authenticated using (
    exists (select 1 from public.customer_order o where o.id = order_id
             and (o.user_id = (select auth.uid()) or public.is_admin())));

-- -----------------------------------------------------------------------------
-- 6. Status efetivo (vencido é calculado pelo prazo)
-- -----------------------------------------------------------------------------
create function public.coupon_effective_status(c public.coupon)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when c.status = 'pending_claim' and c.claim_expires_at <= now() then 'expired'
    when c.status = 'active' and c.expires_at <= now() then 'expired'
    else c.status
  end;
$$;

grant execute on function public.coupon_effective_status(public.coupon) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Registrar postagem (Fase 1: admin; Fase 2: webhook via service_role)
--    Devolve a ação tomada e o cupom, para o servidor montar o link/DM.
-- -----------------------------------------------------------------------------
create function public.register_instagram_post(
  p_username     text,
  p_ref          text default null,
  p_ig_scoped_id text default null
)
returns table (action text, coupon_id uuid, percent_bp int, linked boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := lower(regexp_replace(coalesce(p_username, ''), '^@', ''));
  v_camp     public.coupon_campaign;
  v_acc      public.instagram_account;
  v_coupon   public.coupon;
  v_new_bp   int;
begin
  -- admin (sessão) ou service_role (webhook). auth.uid() nulo = service_role.
  if (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'not_admin';
  end if;

  if v_username !~ '^[a-z0-9._]{1,30}$' then
    raise exception 'invalid_username';
  end if;

  select * into v_camp from public.coupon_campaign where kind = 'instagram_post';
  if not found or not v_camp.active then
    raise exception 'campaign_inactive';
  end if;

  -- Mesma postagem (story id) não conta duas vezes.
  if p_ref is not null and exists (select 1 from public.coupon_event where ref = p_ref) then
    return query select 'duplicate'::text, null::uuid, null::int, null::boolean;
    return;
  end if;

  -- Perfil: pelo id escopado (Fase 2) ou pelo @.
  select * into v_acc from public.instagram_account
   where (p_ig_scoped_id is not null and ig_scoped_id = p_ig_scoped_id)
      or username = v_username
   order by (ig_scoped_id = p_ig_scoped_id) desc nulls last
   limit 1
   for update;

  if not found then
    insert into public.instagram_account (username, ig_scoped_id)
    values (v_username, p_ig_scoped_id)
    returning * into v_acc;
  elsif p_ig_scoped_id is not null and v_acc.ig_scoped_id is null then
    update public.instagram_account set ig_scoped_id = p_ig_scoped_id where id = v_acc.id
    returning * into v_acc;
  end if;

  -- Cupom aberto deste perfil (ou da conta ligada a ele).
  select c.* into v_coupon
    from public.coupon c
   where c.campaign_id = v_camp.id
     and (c.instagram_account_id = v_acc.id
          or (v_acc.user_id is not null and c.user_id = v_acc.user_id))
     and public.coupon_effective_status(c) in ('pending_claim', 'active', 'reserved')
   order by c.created_at desc
   limit 1
   for update;

  if not found then
    -- Novo cupom: aguarda ativação pelo link.
    insert into public.coupon (campaign_id, instagram_account_id, status, percent_bp, claim_expires_at)
    values (v_camp.id, v_acc.id, 'pending_claim', v_camp.step_bp,
            now() + make_interval(days => v_camp.claim_days))
    returning * into v_coupon;

    insert into public.coupon_event (coupon_id, kind, to_bp, ref)
    values (v_coupon.id, 'issued', v_coupon.percent_bp, p_ref);

    return query select 'link'::text, v_coupon.id, v_coupon.percent_bp, v_acc.user_id is not null;
    return;
  end if;

  if v_coupon.status = 'pending_claim' then
    -- Antes de ativar não há upgrade: só reenvia o mesmo link.
    insert into public.coupon_event (coupon_id, kind, ref)
    values (v_coupon.id, 'posted_before_claim', p_ref);
    return query select 'link_again'::text, v_coupon.id, v_coupon.percent_bp, v_acc.user_id is not null;
    return;
  end if;

  -- Ativo (ou reservado num pedido ainda não pago): upgrade até o teto.
  v_new_bp := least(v_coupon.percent_bp + v_camp.step_bp, v_camp.max_bp);

  if v_new_bp = v_coupon.percent_bp then
    insert into public.coupon_event (coupon_id, kind, from_bp, to_bp, ref)
    values (v_coupon.id, 'posted_at_cap', v_coupon.percent_bp, v_coupon.percent_bp, p_ref);
    return query select 'at_cap'::text, v_coupon.id, v_coupon.percent_bp, true;
    return;
  end if;

  update public.coupon set percent_bp = v_new_bp where id = v_coupon.id;
  insert into public.coupon_event (coupon_id, kind, from_bp, to_bp, ref)
  values (v_coupon.id, 'upgraded', v_coupon.percent_bp, v_new_bp, p_ref);

  return query select 'upgraded'::text, v_coupon.id, v_new_bp, true;
end;
$$;

revoke all     on function public.register_instagram_post(text, text, text) from public, anon;
grant  execute on function public.register_instagram_post(text, text, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 8. Ativar o cupom pelo link.
--    Só service_role: o servidor confere a assinatura do link e a sessão antes
--    e passa o usuário. Assim ninguém ativa um cupom só sabendo o id.
-- -----------------------------------------------------------------------------
create function public.claim_coupon(p_coupon_id uuid, p_user_id uuid)
returns text  -- activated | already_yours | other_account | expired | invalid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coupon public.coupon;
  v_camp   public.coupon_campaign;
  v_acc    public.instagram_account;
  v_open   public.coupon;
  v_new_bp int;
begin
  select * into v_coupon from public.coupon where id = p_coupon_id for update;
  if not found then
    return 'invalid';
  end if;

  if v_coupon.status <> 'pending_claim' then
    return case when v_coupon.user_id = p_user_id then 'already_yours' else 'other_account' end;
  end if;

  if public.coupon_effective_status(v_coupon) = 'expired' then
    return 'expired';
  end if;

  select * into v_camp from public.coupon_campaign where id = v_coupon.campaign_id;
  select * into v_acc from public.instagram_account where id = v_coupon.instagram_account_id for update;

  -- Perfil já ligado a OUTRA conta: o cupom pertence àquela conta.
  if v_acc.user_id is not null and v_acc.user_id <> p_user_id then
    return 'other_account';
  end if;

  if v_acc.user_id is null then
    update public.instagram_account set user_id = p_user_id, linked_at = now() where id = v_acc.id;
  end if;

  -- A conta já tem um cupom de postagem aberto (outro perfil do Instagram):
  -- esta postagem vira upgrade dele, e o pendente é encerrado como mesclado.
  select c.* into v_open
    from public.coupon c
   where c.campaign_id = v_camp.id
     and c.user_id = p_user_id
     and c.id <> v_coupon.id
     and public.coupon_effective_status(c) in ('active', 'reserved')
   limit 1
   for update;

  if found then
    v_new_bp := least(v_open.percent_bp + v_coupon.percent_bp, v_camp.max_bp);
    update public.coupon set percent_bp = v_new_bp where id = v_open.id;
    insert into public.coupon_event (coupon_id, kind, from_bp, to_bp, note)
    values (v_open.id, 'upgraded', v_open.percent_bp, v_new_bp, 'postagem de outro perfil ligado à conta');

    update public.coupon
       set status = 'inactive', user_id = p_user_id, inactivated_at = now(),
           inactivated_reason = 'Mesclado ao cupom já ativo da conta'
     where id = v_coupon.id;
    insert into public.coupon_event (coupon_id, kind, note)
    values (v_coupon.id, 'merged', v_open.id::text);
    return 'activated';
  end if;

  update public.coupon
     set status = 'active', user_id = p_user_id, activated_at = now(),
         expires_at = now() + make_interval(days => v_camp.valid_days)
   where id = v_coupon.id;
  insert into public.coupon_event (coupon_id, kind, to_bp)
  values (v_coupon.id, 'activated', v_coupon.percent_bp);

  return 'activated';
end;
$$;

revoke all     on function public.claim_coupon(uuid, uuid) from public, anon, authenticated;
grant  execute on function public.claim_coupon(uuid, uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 9. Descontos disponíveis para a conta (prévia do checkout e "Meus Cupons").
--    Primeira compra aqui é pela CONTA; a regra de verdade (CPF) roda no
--    create_order. Não recebe CPF de propósito: senão viraria um jeito de
--    descobrir se um CPF qualquer já comprou.
-- -----------------------------------------------------------------------------
create function public.my_discount_preview()
returns table (first_purchase_bp int, post_bp int, post_expires_at timestamptz, max_total_bp int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  return query
  select
    (select fp.step_bp
       from public.coupon_campaign fp
      where fp.kind = 'first_purchase' and fp.active
        and not exists (select 1 from public.customer_order o
                         where o.user_id = v_uid and o.paid_at is not null)
        and not exists (select 1 from public.coupon c
                         where c.user_id = v_uid and c.campaign_id = fp.id
                           and c.status in ('inactive', 'used', 'reserved'))),
    pc.percent_bp,
    pc.expires_at,
    (select s.max_total_bp from public.coupon_settings s where s.id = 1)
  from (select null) x
  left join lateral (
    select c.percent_bp, c.expires_at
      from public.coupon c
      join public.coupon_campaign cc on cc.id = c.campaign_id and cc.kind = 'instagram_post' and cc.active
     where c.user_id = v_uid and public.coupon_effective_status(c) = 'active'
     order by c.activated_at desc
     limit 1
  ) pc on true;
end;
$$;

revoke all     on function public.my_discount_preview() from public, anon;
grant  execute on function public.my_discount_preview() to authenticated;

-- -----------------------------------------------------------------------------
-- 10. create_order com descontos.
--     Mesma assinatura da migration de Pix/cartão (create or replace).
-- -----------------------------------------------------------------------------
create or replace function public.create_order(
  p_items            jsonb,
  p_customer         jsonb,
  p_shipping         jsonb,
  p_payment_method   text,
  p_shipping_cents   int  default null,
  p_shipping_service text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_cpf      text := p_customer ->> 'cpf';
  v_order_id uuid;
  v_subtotal int := 0;
  v_item     jsonb;
  v_qty      int;
  v_variant  record;
  v_unit     int;
  v_fp_camp  public.coupon_campaign;
  v_fp       public.coupon;
  v_post     public.coupon;
  v_fp_bp    int := 0;
  v_post_bp  int := 0;
  v_max_bp   int;
  v_total_bp int;
  v_discount int := 0;
  v_fp_cents int := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if p_payment_method is null or p_payment_method not in ('pix', 'card') then
    raise exception 'invalid_payment_method';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_cart';
  end if;

  if p_shipping_cents is not null and p_shipping_cents < 0 then
    raise exception 'invalid_shipping';
  end if;

  insert into public.customer_order (
    user_id, status, payment_method, subtotal_cents, shipping_cents, shipping_service, total_cents,
    customer_name, customer_cpf, customer_phone, customer_email,
    ship_cep, ship_street, ship_number, ship_complement, ship_district, ship_city, ship_state
  )
  values (
    v_uid, 'pending_payment', p_payment_method, 0, p_shipping_cents, p_shipping_service, 0,
    p_customer ->> 'full_name', v_cpf, p_customer ->> 'phone', p_customer ->> 'email',
    p_shipping ->> 'cep', p_shipping ->> 'street', p_shipping ->> 'number',
    p_shipping ->> 'complement', p_shipping ->> 'district', p_shipping ->> 'city', p_shipping ->> 'state'
  )
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::int, 0);
    if v_qty < 1 then
      raise exception 'invalid_quantity';
    end if;

    select pv.id, pv.label, pv.price_pix_cents, pv.price_card_cents, pr.name as product_name
      into v_variant
      from public.product_variant pv
      join public.product pr on pr.id = pv.product_id
      where pv.id = (v_item ->> 'variant_id')::uuid
        and pr.status = 'published';

    if not found then
      raise exception 'variant_not_found';
    end if;

    v_unit := case p_payment_method
                when 'pix' then v_variant.price_pix_cents
                else v_variant.price_card_cents
              end;

    insert into public.order_item (
      order_id, variant_id, product_name, variant_label,
      unit_price_cents, quantity, line_total_cents
    )
    values (
      v_order_id, v_variant.id, v_variant.product_name, v_variant.label,
      v_unit, v_qty, v_unit * v_qty
    );

    v_subtotal := v_subtotal + v_unit * v_qty;
  end loop;

  -- ---------------- Descontos ----------------
  select max_total_bp into v_max_bp from public.coupon_settings where id = 1;

  -- Primeira compra: nenhum pedido PAGO com este CPF nem desta conta, e a conta
  -- não tem cupom de primeira compra inativado/usado/reservado.
  select * into v_fp_camp from public.coupon_campaign where kind = 'first_purchase' and active;
  if found
     and not exists (select 1 from public.customer_order o
                      where o.paid_at is not null and (o.customer_cpf = v_cpf or o.user_id = v_uid))
  then
    select * into v_fp from public.coupon
     where user_id = v_uid and campaign_id = v_fp_camp.id
     order by created_at desc limit 1
     for update;

    if not found then
      insert into public.coupon (campaign_id, user_id, status, percent_bp, activated_at)
      values (v_fp_camp.id, v_uid, 'active', v_fp_camp.step_bp, now())
      returning * into v_fp;
      insert into public.coupon_event (coupon_id, kind, to_bp)
      values (v_fp.id, 'issued', v_fp.percent_bp);
    end if;

    if v_fp.status = 'active' then
      -- Usa o percentual ATUAL da campanha (o admin pode ter mudado).
      v_fp_bp := v_fp_camp.step_bp;
    else
      v_fp := null;
    end if;
  end if;

  -- Cupom de postagem ativo da conta.
  select c.* into v_post
    from public.coupon c
    join public.coupon_campaign cc on cc.id = c.campaign_id and cc.kind = 'instagram_post' and cc.active
   where c.user_id = v_uid and public.coupon_effective_status(c) = 'active'
   order by c.activated_at desc
   limit 1
   for update of c;
  if found then
    v_post_bp := v_post.percent_bp;
  end if;

  v_total_bp := least(v_fp_bp + v_post_bp, coalesce(v_max_bp, 10000));
  -- Primeira compra primeiro; a postagem fica com o que sobra até o teto geral.
  v_fp_bp   := least(v_fp_bp, v_total_bp);
  v_post_bp := v_total_bp - v_fp_bp;

  if v_total_bp > 0 then
    v_discount := floor(v_subtotal * v_total_bp / 10000.0)::int;
    v_fp_cents := least(floor(v_subtotal * v_fp_bp / 10000.0)::int, v_discount);

    if v_fp.id is not null and v_fp_bp > 0 then
      update public.coupon set status = 'reserved', order_id = v_order_id, percent_bp = v_fp_bp
       where id = v_fp.id;
      insert into public.coupon_event (coupon_id, kind, to_bp, note)
      values (v_fp.id, 'reserved', v_fp_bp, v_order_id::text);
      insert into public.order_discount (order_id, coupon_id, kind, percent_bp, amount_cents)
      values (v_order_id, v_fp.id, 'first_purchase', v_fp_bp, v_fp_cents);
    end if;

    if v_post.id is not null and v_post_bp > 0 then
      update public.coupon set status = 'reserved', order_id = v_order_id where id = v_post.id;
      insert into public.coupon_event (coupon_id, kind, to_bp, note)
      values (v_post.id, 'reserved', v_post_bp, v_order_id::text);
      insert into public.order_discount (order_id, coupon_id, kind, percent_bp, amount_cents)
      values (v_order_id, v_post.id, 'instagram_post', v_post_bp, v_discount - v_fp_cents);
    end if;
  end if;

  update public.customer_order
     set subtotal_cents = v_subtotal,
         discount_cents = v_discount,
         total_cents    = v_subtotal - v_discount + coalesce(p_shipping_cents, 0)
   where id = v_order_id;

  insert into public.order_status_event (order_id, status, note)
  values (v_order_id, 'pending_payment', 'Pedido recebido, aguardando pagamento.');

  update public.profile
     set full_name = coalesce(p_customer ->> 'full_name', full_name),
         phone     = coalesce(p_customer ->> 'phone', phone),
         cpf       = coalesce(p_customer ->> 'cpf', cpf)
   where id = v_uid;

  return v_order_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 11. Pedido pago -> cupons usados; cancelado sem pagamento -> cupons devolvidos.
-- -----------------------------------------------------------------------------
create function public.coupon_on_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.coupon;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'paid' then
    for v_c in select * from public.coupon where order_id = new.id and status = 'reserved' for update loop
      update public.coupon set status = 'used', used_at = now() where id = v_c.id;
      insert into public.coupon_event (coupon_id, kind, to_bp, note)
      values (v_c.id, 'used', v_c.percent_bp, new.id::text);
    end loop;
  elsif new.status = 'cancelled' and new.paid_at is null then
    for v_c in select * from public.coupon where order_id = new.id and status = 'reserved' for update loop
      update public.coupon set status = 'active', order_id = null where id = v_c.id;
      insert into public.coupon_event (coupon_id, kind, to_bp, note)
      values (v_c.id, 'released', v_c.percent_bp, new.id::text);
    end loop;
  end if;

  return new;
end;
$$;

create trigger customer_order_coupon_status
  after update of status on public.customer_order
  for each row
  execute function public.coupon_on_order_status();

-- -----------------------------------------------------------------------------
-- 12. Admin: configurar campanhas/teto e inativar cupom.
-- -----------------------------------------------------------------------------
create function public.admin_update_coupon_config(
  p_max_total_bp       int,
  p_fp_active          boolean,
  p_fp_bp              int,
  p_post_active        boolean,
  p_post_step_bp       int,
  p_post_max_bp        int,
  p_post_claim_days    int,
  p_post_valid_days    int
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;

  update public.coupon_settings set max_total_bp = p_max_total_bp, updated_at = now() where id = 1;

  update public.coupon_campaign
     set active = p_fp_active, step_bp = p_fp_bp, max_bp = p_fp_bp, updated_at = now()
   where kind = 'first_purchase';

  update public.coupon_campaign
     set active = p_post_active, step_bp = p_post_step_bp, max_bp = p_post_max_bp,
         claim_days = p_post_claim_days, valid_days = p_post_valid_days, updated_at = now()
   where kind = 'instagram_post';
end;
$$;

revoke all     on function public.admin_update_coupon_config(int, boolean, int, boolean, int, int, int, int) from public, anon;
grant  execute on function public.admin_update_coupon_config(int, boolean, int, boolean, int, int, int, int) to authenticated;

create function public.admin_inactivate_coupon(p_coupon_id uuid, p_reason text)
returns text  -- inactivated | not_found | not_allowed
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.coupon;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;

  select * into v_c from public.coupon where id = p_coupon_id for update;
  if not found then
    return 'not_found';
  end if;
  -- Usado não volta atrás; reservado está num pedido em andamento.
  if v_c.status in ('used', 'reserved', 'inactive') then
    return 'not_allowed';
  end if;

  update public.coupon
     set status = 'inactive', inactivated_at = now(),
         inactivated_reason = left(nullif(trim(p_reason), ''), 200)
   where id = v_c.id;
  insert into public.coupon_event (coupon_id, kind, from_bp, note)
  values (v_c.id, 'inactivated', v_c.percent_bp, left(nullif(trim(p_reason), ''), 200));
  return 'inactivated';
end;
$$;

revoke all     on function public.admin_inactivate_coupon(uuid, text) from public, anon;
grant  execute on function public.admin_inactivate_coupon(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 13. Desvincular o Instagram (LGPD). O cliente apaga o @ e o id escopado
--     ligados à própria conta. O cupom continua dele (está na conta, não no @);
--     a trilha fica sem o perfil. Uma postagem futura do mesmo @ começa do zero
--     (novo link) e, ao ativar, soma ao cupom aberto da conta.
-- -----------------------------------------------------------------------------
create function public.unlink_my_instagram()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_n   int;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  delete from public.instagram_account where user_id = v_uid;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all     on function public.unlink_my_instagram() from public, anon;
grant  execute on function public.unlink_my_instagram() to authenticated;
