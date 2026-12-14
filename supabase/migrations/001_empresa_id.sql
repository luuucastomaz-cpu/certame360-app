-- =====================================================================
-- 001_empresa_id.sql · Camada Zero · item (1) Empresa como eixo de isolamento
-- ---------------------------------------------------------------------
-- APLICAÇÃO MANUAL: rodar pelo administrador no editor SQL do Supabase,
-- nunca automaticamente. Ter este arquivo no repositório não significa
-- que ele já está no banco (ver README.md, "Registro do que foi aplicado").
--
-- O que faz:
--   * cria as funções de acesso por empresa, usadas pelas tabelas novas
--     da Camada Zero (002 a 006) nas regras de RLS;
--   * cria índice em empresa_id nas tabelas existentes que já têm a coluna;
--   * cria a view vw_isolamento_empresa, um relatório de quais tabelas têm
--     empresa_id, RLS ligado e quantas regras.
-- O que NÃO faz (de propósito, para não mudar o Portal no ar):
--   * não liga RLS nem cria regras nas tabelas existentes;
--   * não torna empresa_id obrigatório nem cria chave estrangeira nelas;
--   * não altera a tabela perfis (login e cadastro congelados, L-100).
--   Esses passos ficam para depois do retrato do esquema atual (README).
-- Depende de: nada.
-- =====================================================================

-- ---------- verificação prévia (para com erro, sem alterar nada) ----------
do $$
declare t text;
begin
  if to_regclass('public.empresas') is null then raise exception 'Falta a tabela public.empresas.'; end if;
  if to_regclass('public.perfis')   is null then raise exception 'Falta a tabela public.perfis.'; end if;
  select data_type into t from information_schema.columns where table_schema='public' and table_name='empresas' and column_name='id';
  if t is distinct from 'uuid' then raise exception 'empresas.id não é uuid (é %). Ajuste este arquivo antes de aplicar.', t; end if;
  select data_type into t from information_schema.columns where table_schema='public' and table_name='perfis' and column_name='id';
  if t is distinct from 'uuid' then raise exception 'perfis.id não é uuid (é %).', t; end if;
  select data_type into t from information_schema.columns where table_schema='public' and table_name='perfis' and column_name='empresa_id';
  if t is distinct from 'uuid' then raise exception 'perfis.empresa_id não é uuid (é %).', t; end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='perfis' and column_name='acesso_global') then
    raise exception 'Falta perfis.acesso_global.'; end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='perfis' and column_name='ativo') then
    raise exception 'Falta perfis.ativo.'; end if;
end $$;

begin;

-- ---------- funções de acesso por empresa ----------
-- Empresas que o usuário logado pode ver: a do próprio perfil (se ativo);
-- todas, se o perfil tiver acesso_global.
create or replace function public.fn_empresas_do_usuario()
returns setof uuid
language sql stable security definer
set search_path = public
as $$
  select p.empresa_id from public.perfis p
   where p.id = auth.uid() and coalesce(p.ativo, true) and p.empresa_id is not null
  union
  select e.id from public.empresas e
   where exists (select 1 from public.perfis p
                  where p.id = auth.uid() and coalesce(p.ativo, true) and p.acesso_global is true);
$$;

create or replace function public.fn_tem_acesso_empresa(p_empresa_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select p_empresa_id in (select public.fn_empresas_do_usuario());
$$;

create or replace function public.fn_eh_diretoria_global()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.perfis p
                  where p.id = auth.uid() and coalesce(p.ativo, true) and p.acesso_global is true);
$$;

comment on function public.fn_empresas_do_usuario() is 'Camada Zero (001): empresas visíveis ao usuário logado (perfil próprio ou acesso_global).';
comment on function public.fn_tem_acesso_empresa(uuid) is 'Camada Zero (001): o usuário logado pode ver/operar esta empresa?';
comment on function public.fn_eh_diretoria_global() is 'Camada Zero (001): o usuário logado tem acesso_global (diretoria)?';

revoke all on function public.fn_empresas_do_usuario() from public, anon;
revoke all on function public.fn_tem_acesso_empresa(uuid) from public, anon;
revoke all on function public.fn_eh_diretoria_global() from public, anon;
grant execute on function public.fn_empresas_do_usuario() to authenticated;
grant execute on function public.fn_tem_acesso_empresa(uuid) to authenticated;
grant execute on function public.fn_eh_diretoria_global() to authenticated;

-- ---------- índice em empresa_id nas tabelas existentes que já têm a coluna ----------
-- Só índice: não muda dado nem comportamento do Portal.
do $$
declare r record;
begin
  for r in
    select c.table_name
      from information_schema.columns c
      join information_schema.tables t on t.table_schema=c.table_schema and t.table_name=c.table_name and t.table_type='BASE TABLE'
     where c.table_schema='public' and c.column_name='empresa_id'
       and c.table_name in ('licitacoes','obrigacoes','documentos','modulos','perfis','auditoria','obras',
                            'contratos','lancamentos','rdos','aprovacoes','solicitacoes','tarefas_agentes',
                            'propostas_certame','certame_checklist','certame_declaracoes','orgaos','parceiros','indicacoes')
  loop
    execute format('create index if not exists %I on public.%I (empresa_id)', 'cz_idx_'||r.table_name||'_empresa_id', r.table_name);
  end loop;
end $$;

-- ---------- relatório de isolamento ----------
create or replace view public.vw_isolamento_empresa
with (security_invoker = true) as
select t.table_name                                         as tabela,
       exists (select 1 from information_schema.columns c
                where c.table_schema='public' and c.table_name=t.table_name and c.column_name='empresa_id') as tem_empresa_id,
       coalesce(cl.relrowsecurity, false)                    as rls_ligado,
       (select count(*) from pg_policies p where p.schemaname='public' and p.tablename=t.table_name) as qtd_regras
  from information_schema.tables t
  left join pg_class cl on cl.relname=t.table_name and cl.relnamespace='public'::regnamespace
 where t.table_schema='public' and t.table_type='BASE TABLE';

comment on view public.vw_isolamento_empresa is 'Camada Zero (001): por tabela, se tem empresa_id, se RLS está ligado e quantas regras. Base para fechar o isolamento depois do retrato do esquema.';
revoke all on public.vw_isolamento_empresa from public, anon;
grant select on public.vw_isolamento_empresa to authenticated;

commit;

-- =====================================================================
-- DESFAZER (comentado; rodar manualmente só se precisar voltar atrás).
-- Rodar antes os blocos DESFAZER de 006, 005, 004, 003 e 002, nessa ordem,
-- porque eles usam as funções criadas aqui.
-- ---------------------------------------------------------------------
-- begin;
-- drop view if exists public.vw_isolamento_empresa;
-- do $$ declare r record; begin
--   for r in select indexname from pg_indexes
--             where schemaname='public' and indexname like 'cz\_idx\_%\_empresa\_id' escape '\'
--   loop execute format('drop index if exists public.%I', r.indexname); end loop;
-- end $$;
-- drop function if exists public.fn_tem_acesso_empresa(uuid);
-- drop function if exists public.fn_eh_diretoria_global();
-- drop function if exists public.fn_empresas_do_usuario();
-- commit;
-- =====================================================================
