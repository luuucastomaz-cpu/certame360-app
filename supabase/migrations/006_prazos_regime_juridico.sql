-- =====================================================================
-- 006_prazos_regime_juridico.sql · Camada Zero · item (6)
-- Tabela de prazos por regime jurídico (ESTRUTURA VAZIA) + prazo lido da fonte
-- ---------------------------------------------------------------------
-- APLICAÇÃO MANUAL: rodar pelo administrador no editor SQL do Supabase,
-- nunca automaticamente. Ter este arquivo no repositório não significa
-- que ele já está no banco.
--
-- O que faz:
--   * prazos_regime     : tabela de prazos por regime jurídico. Criada VAZIA:
--                         os prazos do Jurídico ainda não existem. Nenhum
--                         prazo legal é cadastrado aqui por este arquivo.
--   * prazos_registrados: cada prazo lido do edital ou do contrato, registrado
--                         COM A FONTE (documento e trecho: item, cláusula,
--                         página). Quando prazos_regime estiver preenchida,
--                         o registro poderá apontar também para a regra.
-- O que NÃO faz: não junta as fontes de prazo já existentes (obrigações,
--   licitações, tarefas, contratos); não calcula prazo, não cria relógio,
--   alerta nem motor; não muda o Portal.
-- Depende de: 001, 004 (documentos.id uuid verificado).
-- =====================================================================

-- ---------- verificação prévia ----------
do $$
begin
  if to_regprocedure('public.fn_tem_acesso_empresa(uuid)') is null then raise exception 'Aplique 001_empresa_id.sql antes.'; end if;
  if to_regclass('public.documento_dependencias') is null then raise exception 'Aplique 004_documentos_validade_dependencias.sql antes.'; end if;
  if to_regclass('public.prazos_regime') is not null or to_regclass('public.prazos_registrados') is not null then
    raise exception 'Já existe prazos_regime ou prazos_registrados. Confira antes de aplicar.'; end if;
end $$;

begin;

-- ---------- prazos por regime jurídico (vazia) ----------
create table public.prazos_regime (
  id             uuid primary key default gen_random_uuid(),
  regime         text not null,          -- ex.: 'lei_14133', 'lei_8666', 'lei_13303', 'regulamento_proprio'
  ato            text not null,          -- ex.: 'impugnacao_edital', 'recurso', 'contrarrazoes', 'assinatura_contrato'
  prazo_qtd      integer not null check (prazo_qtd > 0),
  prazo_unidade  text not null check (prazo_unidade in ('dias_uteis','dias_corridos','horas','meses')),
  contagem_desde text,                   -- marco inicial (ex.: 'publicacao', 'intimacao', 'sessao')
  base_legal     text not null,          -- artigo / dispositivo
  vigente_desde  date,
  vigente_ate    date,
  notas          text,
  created_at     timestamptz not null default now(),
  check (vigente_ate is null or vigente_desde is null or vigente_ate >= vigente_desde)
);
comment on table public.prazos_regime is 'Camada Zero (006): prazos por regime jurídico. ESTRUTURA VAZIA de propósito: será preenchida pelo Jurídico. Até lá, o prazo é lido do edital/contrato (prazos_registrados).';
create unique index cz_uq_prazos_regime on public.prazos_regime (regime, ato, coalesce(vigente_desde, '1900-01-01'::date));

-- ---------- prazos lidos da fonte ----------
create table public.prazos_registrados (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete restrict,
  ato_tipo            text not null check (ato_tipo in ('licitacao','proposta','habilitacao','contrato','aditivo','medicao','obra','outro')),
  ato_id              uuid,             -- id do ato quando houver
  ato_codigo          text,             -- código legível (ex.: L-123)
  descricao           text not null,    -- o que vence (ex.: 'prazo para impugnação')
  data_limite         date not null,
  hora_limite         time,
  fonte_tipo          text not null check (fonte_tipo in ('edital','contrato','termo_referencia','ata','publicacao','oficio','regime_juridico','outro')),
  fonte_documento_id  uuid references public.documentos(id) on delete set null,
  fonte_trecho        text not null check (length(trim(fonte_trecho)) > 0),   -- item, cláusula, página: de onde o prazo foi lido
  prazo_regime_id     uuid references public.prazos_regime(id) on delete set null,
  registrado_por      text,
  notas               text,
  created_at          timestamptz not null default now(),
  check (ato_id is not null or ato_codigo is not null),
  check (fonte_tipo <> 'regime_juridico' or prazo_regime_id is not null)
);
comment on table public.prazos_registrados is 'Camada Zero (006): prazo lido do edital/contrato, sempre com a fonte (documento e trecho). Não calcula nem dispara nada.';
comment on column public.prazos_registrados.fonte_trecho is 'Obrigatório: item, cláusula ou página de onde o prazo foi lido.';
create index cz_idx_prazos_registrados_empresa_id on public.prazos_registrados (empresa_id);
create index cz_idx_prazos_registrados_data on public.prazos_registrados (empresa_id, data_limite);
create index cz_idx_prazos_registrados_ato on public.prazos_registrados (ato_tipo, ato_id);

alter table public.prazos_regime      enable row level security;
alter table public.prazos_registrados enable row level security;
create policy cz_prazos_regime_ler   on public.prazos_regime for select to authenticated using (true);
create policy cz_prazos_regime_gerir on public.prazos_regime for all    to authenticated using (public.fn_eh_diretoria_global()) with check (public.fn_eh_diretoria_global());
create policy cz_prazos_registrados_empresa on public.prazos_registrados for all to authenticated
  using (public.fn_tem_acesso_empresa(empresa_id)) with check (public.fn_tem_acesso_empresa(empresa_id));

commit;

-- =====================================================================
-- DESFAZER (comentado; rodar manualmente só se precisar voltar atrás).
-- ---------------------------------------------------------------------
-- begin;
-- drop table if exists public.prazos_registrados;
-- drop table if exists public.prazos_regime;
-- commit;
-- =====================================================================
