-- =====================================================================
-- 002_pessoas_papeis.sql · Camada Zero · item (2) Pessoa com papéis
-- ---------------------------------------------------------------------
-- APLICAÇÃO MANUAL: rodar pelo administrador no editor SQL do Supabase,
-- nunca automaticamente. Ter este arquivo no repositório não significa
-- que ele já está no banco.
--
-- O que faz:
--   * papeis          : catálogo de papéis (representante legal, responsável técnico...);
--   * pessoas         : uma pessoa por empresa, opcionalmente ligada a um perfil de login;
--   * pessoa_papeis   : uma pessoa, vários papéis, com início/fim e fonte.
-- Regras: SEM CPF, RG, CNH, senha ou credencial (decisão do Lucas, 14/12).
--   Identificação profissional (CREA/CAU) fica em 005, como vínculo.
-- O que NÃO faz: não altera perfis (login/cadastro congelados, L-100);
--   não muda as colunas rep_* de empresas nem a lista fixa de quem
--   delibera no index.html. Só cria a estrutura.
-- Depende de: 001 (funções de acesso).
-- =====================================================================

-- ---------- verificação prévia ----------
do $$
begin
  if to_regprocedure('public.fn_tem_acesso_empresa(uuid)') is null then
    raise exception 'Aplique 001_empresa_id.sql antes deste arquivo.'; end if;
  if to_regclass('public.pessoas') is not null or to_regclass('public.pessoa_papeis') is not null or to_regclass('public.papeis') is not null then
    raise exception 'Já existe tabela pessoas, papeis ou pessoa_papeis. Confira antes de aplicar.'; end if;
end $$;

begin;

-- ---------- catálogo de papéis ----------
create table public.papeis (
  codigo     text primary key check (codigo ~ '^[a-z][a-z0-9_]*$'),
  nome       text not null,
  descricao  text,
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
comment on table public.papeis is 'Camada Zero (002): catálogo de papéis que uma pessoa pode exercer numa empresa.';

insert into public.papeis (codigo, nome, descricao) values
  ('representante_legal',  'Representante legal',  'Assina pela empresa (declarações, propostas, contratos).'),
  ('socio',                'Sócio',                'Integra o quadro societário.'),
  ('responsavel_tecnico',  'Responsável técnico',  'Responde tecnicamente perante CREA/CAU.'),
  ('procurador',           'Procurador',           'Representa a empresa por procuração (ex.: credenciamento em sessão).'),
  ('diretoria',            'Diretoria',            'Decide e delibera no Portal.'),
  ('operador',             'Operador',             'Opera o Portal no dia a dia.'),
  ('contador',             'Contador',             'Responsável pela contabilidade e documentos fiscais.'),
  ('engenheiro_obra',      'Engenheiro de obra',   'Conduz a execução em campo.');

-- ---------- pessoas ----------
create table public.pessoas (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete restrict,
  nome       text not null check (length(trim(nome)) > 0),
  email      text,
  telefone   text,
  perfil_id  uuid references public.perfis(id) on delete set null,
  ativo      boolean not null default true,
  notas      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, empresa_id)             -- permite a pessoa_papeis amarrar a mesma empresa
);
comment on table public.pessoas is 'Camada Zero (002): pessoas ligadas a uma empresa. Sem CPF/RG/CNH/senha. perfil_id liga ao login quando a pessoa usa o Portal.';
comment on column public.pessoas.perfil_id is 'Opcional: perfil de login (perfis.id) desta pessoa. Não altera perfis.';
create index cz_idx_pessoas_empresa_id on public.pessoas (empresa_id);
create unique index cz_uq_pessoas_empresa_perfil on public.pessoas (empresa_id, perfil_id) where perfil_id is not null;

-- ---------- pessoa_papeis: uma pessoa, vários papéis ----------
create table public.pessoa_papeis (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null,
  pessoa_id    uuid not null,
  papel_codigo text not null references public.papeis(codigo) on update cascade,
  inicio       date,
  fim          date,
  fonte        text,       -- de onde vem o papel: contrato social, procuração, ART, ato de nomeação...
  notas        text,
  created_at   timestamptz not null default now(),
  foreign key (pessoa_id, empresa_id) references public.pessoas (id, empresa_id) on delete cascade,
  check (fim is null or inicio is null or fim >= inicio)
);
comment on table public.pessoa_papeis is 'Camada Zero (002): papéis de cada pessoa na empresa, com vigência e fonte. Uma pessoa pode ter vários papéis.';
create index cz_idx_pessoa_papeis_empresa_id on public.pessoa_papeis (empresa_id);
create index cz_idx_pessoa_papeis_pessoa on public.pessoa_papeis (pessoa_id);
create unique index cz_uq_pessoa_papel_vigente on public.pessoa_papeis (pessoa_id, papel_codigo) where fim is null;

-- ---------- RLS (tabelas novas; não afeta as existentes) ----------
alter table public.papeis        enable row level security;
alter table public.pessoas       enable row level security;
alter table public.pessoa_papeis enable row level security;

create policy cz_papeis_ler      on public.papeis for select to authenticated using (true);
create policy cz_papeis_gerir    on public.papeis for all    to authenticated using (public.fn_eh_diretoria_global()) with check (public.fn_eh_diretoria_global());

create policy cz_pessoas_empresa on public.pessoas for all to authenticated
  using (public.fn_tem_acesso_empresa(empresa_id)) with check (public.fn_tem_acesso_empresa(empresa_id));

create policy cz_pessoa_papeis_empresa on public.pessoa_papeis for all to authenticated
  using (public.fn_tem_acesso_empresa(empresa_id)) with check (public.fn_tem_acesso_empresa(empresa_id));

commit;

-- =====================================================================
-- DESFAZER (comentado; rodar manualmente só se precisar voltar atrás).
-- Rodar antes os DESFAZER de 006, 005 e 004 (podem referenciar pessoas).
-- ---------------------------------------------------------------------
-- begin;
-- drop table if exists public.pessoa_papeis;
-- drop table if exists public.pessoas;
-- drop table if exists public.papeis;
-- commit;
-- =====================================================================
