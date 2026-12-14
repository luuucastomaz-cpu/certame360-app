-- =====================================================================
-- 005_cadastros_mestres.sql · Camada Zero · item (5)
-- Cadastros mestres / vínculos essenciais (CREA/CAU, OrçaFascio, órgãos, portais)
-- ---------------------------------------------------------------------
-- APLICAÇÃO MANUAL: rodar pelo administrador no editor SQL do Supabase,
-- nunca automaticamente. Ter este arquivo no repositório não significa
-- que ele já está no banco.
--
-- O que faz:
--   * vinculo_tipos : catálogo dos tipos de vínculo (CREA, CAU, OrçaFascio,
--                     portal de compras, cadastro em órgão, SICAF...);
--   * vinculos      : cada vínculo da empresa (ou de uma pessoa dela), com
--                     identificador público, situação, validade e a
--                     REFERÊNCIA AO COFRE onde o acesso está guardado.
-- REGRA: nenhuma senha, token, login secreto ou credencial entra aqui.
--   O acesso fica no cofre; a tabela guarda só o endereço dele, no formato
--   cofre://caminho (coluna cofre_ref). Sem CPF, RG ou CNH.
-- O que NÃO faz: não cria nem migra acesso de ninguém; não toca em login,
--   cadastro ou credenciais da L-100 (congelados); não muda o Portal.
-- Depende de: 001, 002 (pessoas), 003 (orgaos.id uuid), 004 (documentos.id uuid).
-- =====================================================================

-- ---------- verificação prévia ----------
do $$
begin
  if to_regprocedure('public.fn_tem_acesso_empresa(uuid)') is null then raise exception 'Aplique 001_empresa_id.sql antes.'; end if;
  if to_regclass('public.pessoas') is null then raise exception 'Aplique 002_pessoas_papeis.sql antes.'; end if;
  if to_regclass('public.entes') is null then raise exception 'Aplique 003_orgaos_cnpj.sql antes.'; end if;
  if to_regclass('public.documento_dependencias') is null then raise exception 'Aplique 004_documentos_validade_dependencias.sql antes.'; end if;
  if to_regclass('public.vinculos') is not null or to_regclass('public.vinculo_tipos') is not null then
    raise exception 'Já existe vinculos ou vinculo_tipos. Confira antes de aplicar.'; end if;
end $$;

begin;

-- ---------- catálogo de tipos de vínculo ----------
create table public.vinculo_tipos (
  codigo     text primary key check (codigo ~ '^[a-z][a-z0-9_]*$'),
  nome       text not null,
  grupo      text not null check (grupo in ('conselho_profissional','ferramenta','portal_compras','cadastro_orgao','outro')),
  descricao  text,
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
comment on table public.vinculo_tipos is 'Camada Zero (005): tipos de vínculo essencial (conselho profissional, ferramenta, portal de compras, cadastro em órgão).';

insert into public.vinculo_tipos (codigo, nome, grupo, descricao) values
  ('crea',           'CREA',                       'conselho_profissional', 'Registro da empresa ou do profissional no CREA (por UF).'),
  ('cau',            'CAU',                        'conselho_profissional', 'Registro da empresa ou do profissional no CAU.'),
  ('orcafascio',     'OrçaFascio',                 'ferramenta',            'Ferramenta de orçamento usada nas propostas.'),
  ('portal_compras', 'Portal de compras',          'portal_compras',        'Plataforma de licitação (ex.: Compras.gov.br, BLL, Licitações-e, portais próprios).'),
  ('sicaf',          'SICAF',                      'cadastro_orgao',        'Cadastro unificado de fornecedores do governo federal.'),
  ('cadastro_orgao', 'Cadastro em órgão',          'cadastro_orgao',        'Cadastro de fornecedor / CRC num órgão específico.'),
  ('outro',          'Outro vínculo',              'outro',                 'Vínculo essencial que não se encaixa nos demais.');

-- ---------- vínculos ----------
create table public.vinculos (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas(id) on delete restrict,
  tipo_codigo   text not null references public.vinculo_tipos(codigo) on update cascade,
  pessoa_id     uuid,                                     -- quando o vínculo é de um profissional (ex.: CREA do responsável técnico)
  orgao_id      uuid references public.orgaos(id) on delete set null,   -- quando o vínculo é com um órgão (cadastro, CRC)
  documento_id  uuid references public.documentos(id) on delete set null, -- comprovante (ex.: certidão de registro)
  nome          text not null,                            -- ex.: 'CREA-MA', 'Compras.gov.br'
  identificador text,                                     -- número público do registro / cadastro (nunca senha)
  uf            char(2) check (uf ~ '^[A-Z]{2}$'),
  url           text check (url is null or url ~* '^https?://'),
  situacao      text not null default 'ativo' check (situacao in ('ativo','pendente','suspenso','encerrado')),
  validade      date,
  cofre_ref     text check (cofre_ref is null or cofre_ref ~ '^cofre://[A-Za-z0-9._/-]+$'),
  notas         text check (notas is null or notas !~* '(senha|password|token|secret)\s*[:=]'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (pessoa_id, empresa_id) references public.pessoas (id, empresa_id) on delete cascade
);
comment on table public.vinculos is 'Camada Zero (005): vínculos essenciais da empresa (CREA/CAU, OrçaFascio, órgãos, portais). SEM senha/credencial: só cofre_ref.';
comment on column public.vinculos.cofre_ref is 'Referência ao cofre onde o acesso está guardado (formato cofre://caminho). Nunca o segredo em si.';
comment on column public.vinculos.identificador is 'Número público do registro ou cadastro. Nunca senha, token, CPF, RG ou CNH.';
create index cz_idx_vinculos_empresa_id on public.vinculos (empresa_id);
create index cz_idx_vinculos_tipo on public.vinculos (tipo_codigo);
create index cz_idx_vinculos_validade on public.vinculos (empresa_id, validade);

alter table public.vinculo_tipos enable row level security;
alter table public.vinculos      enable row level security;
create policy cz_vinculo_tipos_ler   on public.vinculo_tipos for select to authenticated using (true);
create policy cz_vinculo_tipos_gerir on public.vinculo_tipos for all    to authenticated using (public.fn_eh_diretoria_global()) with check (public.fn_eh_diretoria_global());
create policy cz_vinculos_empresa on public.vinculos for all to authenticated
  using (public.fn_tem_acesso_empresa(empresa_id)) with check (public.fn_tem_acesso_empresa(empresa_id));

commit;

-- =====================================================================
-- DESFAZER (comentado; rodar manualmente só se precisar voltar atrás).
-- ---------------------------------------------------------------------
-- begin;
-- drop table if exists public.vinculos;
-- drop table if exists public.vinculo_tipos;
-- commit;
-- =====================================================================
