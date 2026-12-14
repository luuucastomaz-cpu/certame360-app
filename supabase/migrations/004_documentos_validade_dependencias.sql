-- =====================================================================
-- 004_documentos_validade_dependencias.sql · Camada Zero · item (4)
-- Documento da empresa com validade e grafo de dependência documento → atos
-- ---------------------------------------------------------------------
-- APLICAÇÃO MANUAL: rodar pelo administrador no editor SQL do Supabase,
-- nunca automaticamente. Ter este arquivo no repositório não significa
-- que ele já está no banco.
--
-- O que faz:
--   * índice em documentos (empresa_id, validade);
--   * vw_documentos_validade : cada documento com a cadeia de versões
--     (documento_pai_id), se é a última versão e a situação da validade;
--   * documento_dependencias : grafo documento → atos (licitação, proposta,
--     contrato, aditivo, medição, obra...), com a exigência e a fonte;
--   * vw_documento_atos_em_risco : atos que dependem de um documento cuja
--     ÚLTIMA versão está vencida, vence em até 30 dias ou não tem validade.
-- A dependência aponta para qualquer versão do documento; as views resolvem
-- sempre para a versão mais recente da mesma cadeia. Assim, subir nova versão
-- de uma certidão não exige refazer o grafo.
-- O que NÃO faz: não cria alerta, relógio nem tarefa automática (fora da
--   Camada Zero); não altera as colunas existentes de documentos; não muda o Portal.
-- Depende de: 001 (fn_tem_acesso_empresa).
-- =====================================================================

-- ---------- verificação prévia ----------
do $$
declare t text; c text;
begin
  if to_regprocedure('public.fn_tem_acesso_empresa(uuid)') is null then raise exception 'Aplique 001_empresa_id.sql antes.'; end if;
  if to_regclass('public.documentos') is null then raise exception 'Falta a tabela public.documentos.'; end if;
  if to_regclass('public.documento_dependencias') is not null then raise exception 'Já existe documento_dependencias. Confira antes de aplicar.'; end if;
  select data_type into t from information_schema.columns where table_schema='public' and table_name='documentos' and column_name='id';
  if t is distinct from 'uuid' then raise exception 'documentos.id não é uuid (é %).', t; end if;
  select data_type into t from information_schema.columns where table_schema='public' and table_name='documentos' and column_name='empresa_id';
  if t is distinct from 'uuid' then raise exception 'documentos.empresa_id não é uuid (é %).', t; end if;
  select data_type into t from information_schema.columns where table_schema='public' and table_name='documentos' and column_name='validade';
  if t is null or t not in ('date','timestamp without time zone','timestamp with time zone') then
    raise exception 'documentos.validade ausente ou com tipo % (esperado date/timestamp).', coalesce(t,'—'); end if;
  foreach c in array array['documento_pai_id','nome','categoria','status','entidade_tipo','entidade_codigo','created_at'] loop
    if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='documentos' and column_name=c) then
      raise exception 'Falta a coluna documentos.%.', c; end if;
  end loop;
end $$;

begin;

-- ---------- índice de validade ----------
create index if not exists cz_idx_documentos_empresa_validade on public.documentos (empresa_id, validade);
create index if not exists cz_idx_documentos_pai on public.documentos (documento_pai_id);

-- ---------- view de validade (com cadeia de versões) ----------
create or replace view public.vw_documentos_validade
with (security_invoker = true) as
with recursive cadeia as (
  select d.id, d.id as raiz_id, 1 as nivel
    from public.documentos d
   where d.documento_pai_id is null
  union all
  select f.id, c.raiz_id, c.nivel + 1
    from public.documentos f
    join cadeia c on f.documento_pai_id = c.id
   where c.nivel < 100                               -- proteção contra ciclo
)
select d.id,
       d.empresa_id,
       d.nome,
       d.categoria,
       d.entidade_tipo,
       d.entidade_codigo,
       d.status,
       d.documento_pai_id,
       coalesce(c.raiz_id, d.id)                     as raiz_id,
       not exists (select 1 from public.documentos f where f.documento_pai_id = d.id) as ultima_versao,
       d.validade::date                              as validade,
       (d.validade::date - current_date)             as dias_para_vencer,
       case
         when d.validade is null                         then 'sem_validade'
         when d.validade::date <  current_date           then 'vencido'
         when d.validade::date <= current_date + 30      then 'vence_30d'
         else 'vigente'
       end                                           as situacao_validade,
       d.created_at
  from public.documentos d
  left join cadeia c on c.id = d.id;

comment on view public.vw_documentos_validade is 'Camada Zero (004): documentos com cadeia de versões (raiz_id), última versão e situação da validade (vencido, vence_30d, vigente, sem_validade).';
revoke all on public.vw_documentos_validade from public, anon;
grant select on public.vw_documentos_validade to authenticated;

-- ---------- grafo de dependência documento → atos ----------
create table public.documento_dependencias (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete restrict,
  documento_id uuid not null references public.documentos(id) on delete cascade,
  ato_tipo     text not null check (ato_tipo in ('licitacao','proposta','habilitacao','contrato','aditivo','medicao','obra','outro')),
  ato_id       uuid,          -- id do ato quando houver (ex.: licitacoes.id, contratos.id)
  ato_codigo   text,          -- código legível (ex.: L-123, número do contrato)
  exigencia    text,          -- o que exige o documento (ex.: item 9.4.2 do edital, cláusula 7ª)
  obrigatorio  boolean not null default true,
  fonte        text,          -- onde a exigência foi lida (edital, contrato, termo de referência...)
  notas        text,
  created_at   timestamptz not null default now(),
  check (ato_id is not null or ato_codigo is not null)
);
comment on table public.documento_dependencias is 'Camada Zero (004): grafo documento → atos. Cada linha diz que um ato depende de um documento da empresa. Resolve para a última versão do documento.';
create index cz_idx_documento_dependencias_empresa_id on public.documento_dependencias (empresa_id);
create index cz_idx_docdep_documento on public.documento_dependencias (documento_id);
create index cz_idx_docdep_ato on public.documento_dependencias (ato_tipo, ato_id);
create unique index cz_uq_docdep on public.documento_dependencias (documento_id, ato_tipo, coalesce(ato_id::text, ato_codigo), coalesce(exigencia, ''));

-- A dependência só pode ligar documento da mesma empresa.
create or replace function public.fn_cz_docdep_mesma_empresa()
returns trigger language plpgsql security definer set search_path = public as $$
declare e uuid;
begin
  select empresa_id into e from public.documentos where id = new.documento_id;
  if e is distinct from new.empresa_id then
    raise exception 'O documento % não pertence à empresa %.', new.documento_id, new.empresa_id;
  end if;
  return new;
end $$;
create trigger cz_docdep_mesma_empresa before insert or update of documento_id, empresa_id on public.documento_dependencias
  for each row execute function public.fn_cz_docdep_mesma_empresa();

alter table public.documento_dependencias enable row level security;
create policy cz_docdep_empresa on public.documento_dependencias for all to authenticated
  using (public.fn_tem_acesso_empresa(empresa_id)) with check (public.fn_tem_acesso_empresa(empresa_id));

-- ---------- atos em risco por documento ----------
create or replace view public.vw_documento_atos_em_risco
with (security_invoker = true) as
select dep.id               as dependencia_id,
       dep.empresa_id,
       dep.ato_tipo,
       dep.ato_id,
       dep.ato_codigo,
       dep.exigencia,
       dep.obrigatorio,
       ult.id               as documento_vigente_id,
       ult.nome             as documento_nome,
       ult.categoria        as documento_categoria,
       ult.validade,
       ult.dias_para_vencer,
       ult.situacao_validade
  from public.documento_dependencias dep
  join public.vw_documentos_validade ref on ref.id = dep.documento_id
  join public.vw_documentos_validade ult on ult.raiz_id = ref.raiz_id and ult.ultima_versao
 where ult.situacao_validade in ('vencido','vence_30d','sem_validade');

comment on view public.vw_documento_atos_em_risco is 'Camada Zero (004): atos que dependem de documento cuja última versão está vencida, vence em até 30 dias ou não tem validade.';
revoke all on public.vw_documento_atos_em_risco from public, anon;
grant select on public.vw_documento_atos_em_risco to authenticated;

commit;

-- =====================================================================
-- DESFAZER (comentado; rodar manualmente só se precisar voltar atrás).
-- ---------------------------------------------------------------------
-- begin;
-- drop view if exists public.vw_documento_atos_em_risco;
-- drop table if exists public.documento_dependencias;
-- drop function if exists public.fn_cz_docdep_mesma_empresa();
-- drop view if exists public.vw_documentos_validade;
-- drop index if exists public.cz_idx_documentos_pai;
-- drop index if exists public.cz_idx_documentos_empresa_validade;
-- commit;
-- =====================================================================
