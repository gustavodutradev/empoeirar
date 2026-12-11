-- =============================================================================
-- Empoeirar — limpeza da tabela rate_limit.
--
-- rate_limit_hit cria uma linha por chave e nada apagava: a tabela crescia sem
-- limite e guardava ids de usuário e IPs (chaves cep:, freight:,
-- custom-request:) por tempo indeterminado. IP é dado pessoal (LGPD).
--
-- Regra: apaga linhas cuja janela começou há mais de 1 dia. A maior janela em
-- uso é de 1 hora (alertas e resgate de cupom), então nenhuma janela ativa é
-- afetada. Uma linha apagada só faz a próxima chamada começar a contar do zero,
-- que é o mesmo que aconteceria com a janela expirada.
--
-- Prazo fixo, sem parâmetro: ninguém consegue chamar com um prazo curto e zerar
-- os limites em andamento.
--
-- Chamada pelo cron diário (/api/cron/expire-orders) com a service_role.
-- =============================================================================

create function public.rate_limit_purge()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted int;
begin
  delete from public.rate_limit
  where window_start < now() - interval '1 day';

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

comment on function public.rate_limit_purge() is
  'Apaga linhas de rate_limit com janela iniciada há mais de 1 dia. Só service_role (cron diário).';

revoke all     on function public.rate_limit_purge() from public, anon, authenticated;
grant  execute on function public.rate_limit_purge() to service_role;
