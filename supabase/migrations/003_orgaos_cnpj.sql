-- =====================================================================
-- 003_orgaos_cnpj.sql · Camada Zero · item (3) Órgão por CNPJ ligado ao ente
-- ---------------------------------------------------------------------
-- APLICAÇÃO MANUAL: rodar pelo administrador no editor SQL do Supabase,
-- nunca automaticamente. Ter este arquivo no repositório não significa
-- que ele já está no banco.
--
-- O que faz:
--   * entes          : ente federativo (União, estado, DF, município), com CNPJ e código IBGE;
--   * orgaos         : acrescenta cnpj, sigla, esfera e ente_id (colunas novas, opcionais);
--   * licitacoes     : acrescenta orgao_id (opcional). Hoje a ligação é por texto (orgao_nome);
--   * normaliza CNPJ para 14 dígitos (gatilho) e indexa orgaos.cnpj.
-- Observação de desenho: órgãos e entes são dados públicos, comuns a todas
--   as empresas; por isso NÃO têm empresa_id (ver README / resposta da Fase B).
-- O que NÃO faz: não preenche orgao_id nas licitações (isso exige revisão
--   manual a partir de orgao_nome); não remove orgao_nome; não muda o Portal.
-- Depende de: 001 (fn_eh_diretoria_global).
-- =====================================================================

-- ---------- verificação prévia ----------
do $$
declare t text;
begin
  if to_regprocedure('public.fn_eh_diretoria_global()') is null then raise exception 'Aplique 001_empresa_id.sql antes.'; end if;
  if to_regclass('public.orgaos') is null     then raise exception 'Falta a tabela public.orgaos.'; end if;
  if to_regclass('public.licitacoes') is null then raise exception 'Falta a tabela public.licitacoes.'; end if;
  if to_regclass('public.entes') is not null  then raise exception 'Já existe a tabela entes. Confira antes de aplicar.'; end if;
  select data_type into t from information_schema.columns where table_schema='public' and table_name='orgaos' and column_name='id';
  if t is distinct from 'uuid' then raise exception 'orgaos.id não é uuid (é %). Ajuste este arquivo antes de aplicar.', t; end if;
  select data_type into t from information_schema.columns where table_schema='public' and table_name='orgaos' and column_name='cnpj';
  if t is not null and t not in ('text','character varying') then raise exception 'orgaos.cnpj já existe com tipo % (esperado texto).', t; end if;
  select data_type into t from information_schema.columns where table_schema='public' and table_name='licitacoes' and column_name='orgao_id';
  if t is not null and t <> 'uuid' then raise exception 'licitacoes.orgao_id já existe com tipo % (esperado uuid).', t; end if;
end $$;

begin;

-- ---------- normalização de CNPJ (só dígitos) ----------
create or replace function public.fn_cz_normaliza_cnpj()
returns trigger language plpgsql as $$
begin
  if new.cnpj is not null then
    new.cnpj := nullif(regexp_replace(new.cnpj, '\D', '', 'g'), '');
  end if;
  return new;
end $$;
comment on function public.fn_cz_normaliza_cnpj() is 'Camada Zero (003): guarda CNPJ só com dígitos.';

-- ---------- entes federativos ----------
create table public.entes (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  esfera      text not null check (esfera in ('federal','estadual','distrital','municipal')),
  uf          char(2) check (uf ~ '^[A-Z]{2}$'),
  codigo_ibge text check (codigo_ibge ~ '^\d{1,7}$'),
  cnpj        text check (cnpj ~ '^\d{14}$'),
  created_at  timestamptz not null default now(),
  check (esfera = 'federal' or uf is not null)
);
comment on table public.entes is 'Camada Zero (003): ente federativo ao qual o órgão pertence (União, estado, DF, município).';
create unique index cz_uq_entes_cnpj on public.entes (cnpj) where cnpj is not null;
create unique index cz_uq_entes_ibge on public.entes (codigo_ibge) where codigo_ibge is not null;
create trigger cz_entes_normaliza_cnpj before insert or update of cnpj on public.entes
  for each row execute function public.fn_cz_normaliza_cnpj();

alter table public.entes enable row level security;
create policy cz_entes_ler   on public.entes for select to authenticated using (true);
create policy cz_entes_gerir on public.entes for all    to authenticated using (public.fn_eh_diretoria_global()) with check (public.fn_eh_diretoria_global());

-- ---------- órgãos: colunas novas (opcionais) ----------
alter table public.orgaos add column if not exists cnpj    text;
alter table public.orgaos add column if not exists sigla   text;
alter table public.orgaos add column if not exists esfera  text;
alter table public.orgaos add column if not exists ente_id uuid references public.entes(id) on delete set null;

comment on column public.orgaos.cnpj    is 'Camada Zero (003): CNPJ do órgão, só dígitos. Chave de identificação do órgão.';
comment on column public.orgaos.ente_id is 'Camada Zero (003): ente federativo ao qual o órgão pertence.';

-- CHECK só para gravações novas (NOT VALID): dados antigos não bloqueiam a aplicação.
alter table public.orgaos add constraint cz_orgaos_cnpj_formato check (cnpj is null or cnpj ~ '^\d{14}$') not valid;
alter table public.orgaos add constraint cz_orgaos_esfera check (esfera is null or esfera in ('federal','estadual','distrital','municipal')) not valid;

create trigger cz_orgaos_normaliza_cnpj before insert or update of cnpj on public.orgaos
  for each row execute function public.fn_cz_normaliza_cnpj();

-- Índice de CNPJ: único se não houver repetidos; senão comum, com aviso.
do $$
begin
  if exists (select 1 from public.orgaos
              where cnpj is not null
              group by regexp_replace(cnpj, '\D', '', 'g') having count(*) > 1) then
    create index cz_idx_orgaos_cnpj on public.orgaos (cnpj);
    raise notice 'Há CNPJ repetido em orgaos: índice criado sem unicidade. Revise os repetidos e troque por índice único.';
  else
    create unique index cz_uq_orgaos_cnpj on public.orgaos (cnpj) where cnpj is not null;
  end if;
end $$;
create index cz_idx_orgaos_ente on public.orgaos (ente_id);

-- ---------- licitações: ligação ao órgão por id (opcional) ----------
alter table public.licitacoes add column if not exists orgao_id uuid references public.orgaos(id) on delete set null;
comment on column public.licitacoes.orgao_id is 'Camada Zero (003): órgão da licitação por id. orgao_nome continua sendo usado pelo Portal até a migração dos dados.';
create index if not exists cz_idx_licitacoes_orgao on public.licitacoes (orgao_id);

commit;

-- =====================================================================
-- DESFAZER (comentado; rodar manualmente só se precisar voltar atrás).
-- Atenção: as colunas abaixo só devem ser removidas se foram criadas por
-- este arquivo (confira se orgaos.cnpj já existia antes da aplicação).
-- ---------------------------------------------------------------------
-- begin;
-- drop index if exists public.cz_idx_licitacoes_orgao;
-- alter table public.licitacoes drop column if exists orgao_id;
-- drop trigger if exists cz_orgaos_normaliza_cnpj on public.orgaos;
-- drop index if exists public.cz_uq_orgaos_cnpj;
-- drop index if exists public.cz_idx_orgaos_cnpj;
-- drop index if exists public.cz_idx_orgaos_ente;
-- alter table public.orgaos drop constraint if exists cz_orgaos_cnpj_formato;
-- alter table public.orgaos drop constraint if exists cz_orgaos_esfera;
-- alter table public.orgaos drop column if exists ente_id;
-- alter table public.orgaos drop column if exists esfera;
-- alter table public.orgaos drop column if exists sigla;
-- alter table public.orgaos drop column if exists cnpj;   -- só se foi criada aqui
-- drop table if exists public.entes;
-- drop function if exists public.fn_cz_normaliza_cnpj();
-- commit;
-- =====================================================================
