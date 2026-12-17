-- ECOMONIT v1 — tabela de eventos (somente inserção) com isolamento por empresa.
-- Rodar uma vez no Supabase (SQL Editor) do projeto do Portal. Não altera nenhuma tabela existente.
-- Depois de rodar, o módulo deixa o modo de demonstração local e passa a gravar aqui sozinho.

create extension if not exists pgcrypto;

create table if not exists public.ecomonit_eventos (
  id            uuid primary key default gen_random_uuid(),
  seq           bigint generated always as identity,
  empresa_id    uuid not null references public.empresas(id),
  tipo          text not null,
  obra_id       text,
  trecho_id     text,
  dados         jsonb not null default '{}'::jsonb,
  hash          text not null,
  hash_anterior text,
  autor_id      uuid default auth.uid(),
  autor_nome    text,
  carimbo       text not null,               -- data/hora do cliente, entra no hash
  criado_em     timestamptz not null default now()  -- data/hora do servidor
);

create index if not exists ecomonit_eventos_emp_seq on public.ecomonit_eventos (empresa_id, seq);
create unique index if not exists ecomonit_eventos_hash on public.ecomonit_eventos (hash);

-- Somente inserção: nenhum registro pode ser alterado ou apagado, nem por quem tem acesso total.
create or replace function public.ecomonit_somente_insercao() returns trigger
language plpgsql as $$
begin
  raise exception 'ecomonit_eventos aceita somente inserção (trilha de auditoria)';
end $$;

drop trigger if exists ecomonit_eventos_imutavel on public.ecomonit_eventos;
create trigger ecomonit_eventos_imutavel
  before update or delete on public.ecomonit_eventos
  for each row execute function public.ecomonit_somente_insercao();

-- Isolamento por empresa: cada usuário vê e grava só na empresa do seu perfil;
-- quem tem acesso_global (Lucas e Gabriel) vê todas.
alter table public.ecomonit_eventos enable row level security;

drop policy if exists ecomonit_ler on public.ecomonit_eventos;
create policy ecomonit_ler on public.ecomonit_eventos for select to authenticated
  using (
    empresa_id in (select p.empresa_id from public.perfis p where p.id = auth.uid())
    or exists (select 1 from public.perfis p where p.id = auth.uid() and p.acesso_global)
  );

drop policy if exists ecomonit_inserir on public.ecomonit_eventos;
create policy ecomonit_inserir on public.ecomonit_eventos for insert to authenticated
  with check (
    (empresa_id in (select p.empresa_id from public.perfis p where p.id = auth.uid())
     or exists (select 1 from public.perfis p where p.id = auth.uid() and p.acesso_global))
    and (autor_id is null or autor_id = auth.uid())
  );

grant select, insert on public.ecomonit_eventos to authenticated;
