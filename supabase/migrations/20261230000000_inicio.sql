-- Marginália: tabelas, regras de acesso e sincronização.
--
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em Run, uma vez.
--
-- Cada linha pertence a um usuário e só ele a acessa (Row Level Security). As
-- datas são em milissegundos, como no app. A exclusão é sempre lógica: o app
-- não tem permissão de apagar linhas.

begin;

-- ---------- Tabelas ----------

create table public.books (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  rev bigint not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  file_name text not null,
  file_size bigint not null,
  title text not null,
  author text not null,
  page_count integer not null,
  status text not null check (status in ('unread', 'reading', 'finished')),
  finished_at bigint,
  primary key (user_id, id)
);

create table public.annotations (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  rev bigint not null,
  book_id uuid not null,
  type text not null check (type in ('highlight', 'note', 'bookmark')),
  page integer not null,
  color text check (color in ('yellow', 'green', 'blue', 'pink')),
  note text not null,
  anchor jsonb,
  point jsonb,
  primary key (user_id, id)
);

create table public.reading_positions (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  rev bigint not null,
  book_id uuid not null,
  device_id text not null,
  mode text not null check (mode in ('page', 'text')),
  page integer not null,
  y double precision not null,
  text_offset integer,
  extraction_version integer not null,
  primary key (user_id, id)
);

create table public.reading_sessions (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  rev bigint not null,
  book_id uuid not null,
  device_id text not null,
  started_at bigint not null,
  active_seconds double precision not null,
  pages_read integer not null,
  primary key (user_id, id)
);

create table public.collections (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  rev bigint not null,
  name text not null,
  primary key (user_id, id)
);

create table public.book_collections (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  rev bigint not null,
  book_id uuid not null,
  collection_id uuid not null,
  primary key (user_id, id)
);

-- Última revisão dada a cada usuário. Só o gatilho abaixo mexe aqui.
create table public.sync_counters (
  user_id uuid primary key references auth.users on delete cascade,
  rev bigint not null
);

-- ---------- Revisões ----------

-- Toda gravação recebe a próxima revisão do usuário. A linha do contador fica
-- travada até o fim da transação, então as revisões aparecem em ordem: quem já
-- leu até a revisão N nunca perde uma menor que ainda estava sendo gravada.
create function public.set_rev() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sync_counters as c (user_id, rev) values (new.user_id, 1)
  on conflict (user_id) do update set rev = c.rev + 1
  returning c.rev into new.rev;
  return new;
end;
$$;
revoke all on function public.set_rev() from public, anon, authenticated;

-- ---------- Acesso ----------

revoke all on public.sync_counters from anon, authenticated;
alter table public.sync_counters enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['books', 'annotations', 'reading_positions',
    'reading_sessions', 'collections', 'book_collections']
  loop
    execute format('create index on public.%I (user_id, rev)', t);
    execute format('create trigger set_rev before insert or update on public.%I
      for each row execute function public.set_rev()', t);

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('create policy "ler o que é seu" on public.%I for select
      to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "criar o que é seu" on public.%I for insert
      to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "mudar o que é seu" on public.%I for update
      to authenticated using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id)', t);
  end loop;
end;
$$;

-- ---------- Sincronização ----------

-- Tudo o que mudou depois da revisão `since`, em ordem.
create function public.pull_changes(since bigint, max_rows integer default 500)
returns table (tbl text, rev bigint, data jsonb)
language sql stable security invoker set search_path = '' as $$
  select x.tbl, x.rev, x.data - 'user_id'
  from (
    select 'books' as tbl, t.rev, to_jsonb(t) as data
      from public.books t where t.user_id = (select auth.uid()) and t.rev > since
    union all
    select 'annotations', t.rev, to_jsonb(t)
      from public.annotations t where t.user_id = (select auth.uid()) and t.rev > since
    union all
    select 'reading_positions', t.rev, to_jsonb(t)
      from public.reading_positions t where t.user_id = (select auth.uid()) and t.rev > since
    union all
    select 'reading_sessions', t.rev, to_jsonb(t)
      from public.reading_sessions t where t.user_id = (select auth.uid()) and t.rev > since
    union all
    select 'collections', t.rev, to_jsonb(t)
      from public.collections t where t.user_id = (select auth.uid()) and t.rev > since
    union all
    select 'book_collections', t.rev, to_jsonb(t)
      from public.book_collections t where t.user_id = (select auth.uid()) and t.rev > since
  ) x
  order by x.rev
  limit least(max_rows, 1000);
$$;

-- Grava uma lista de [{tbl, base, data}]. `base` é a revisão que o aparelho
-- conhecia (null se nunca viu a linha). Se a linha mudou desde então, nada é
-- gravado e a versão atual volta em `current`, para o app juntar as duas.
create function public.push_changes(changes jsonb)
returns table (tbl text, id uuid, status text, rev bigint, current jsonb)
language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  item jsonb;
  row_data jsonb;
  cols text;
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'É preciso entrar na conta' using errcode = '28000';
  end if;

  for item in select value from jsonb_array_elements(changes)
  loop
    tbl := item ->> 'tbl';
    if tbl not in ('books', 'annotations', 'reading_positions',
      'reading_sessions', 'collections', 'book_collections') then
      raise exception 'Tabela desconhecida';
    end if;
    row_data := item -> 'data';
    status := 'conflict';
    rev := null;
    current := null;

    begin
      id := (row_data ->> 'id')::uuid;

      -- Só as colunas que existem dos dois lados, para o app e o banco poderem
      -- ser atualizados em momentos diferentes.
      select string_agg(quote_ident(a.attname), ', ') into cols
      from pg_catalog.pg_attribute a
      where a.attrelid = format('public.%I', tbl)::regclass
        and a.attnum > 0 and not a.attisdropped
        and a.attname not in ('user_id', 'id', 'rev')
        and row_data ? a.attname;

      if item ->> 'base' is null then
        execute format(
          'insert into public.%1$I as t (user_id, id, %2$s)
           select $2, $3, %2$s from jsonb_populate_record(null::public.%1$I, $1)
           on conflict (user_id, id) do nothing returning t.rev', tbl, cols)
        into rev using row_data, uid, id;
      else
        execute format(
          'update public.%1$I as t set (%2$s) =
             (select %2$s from jsonb_populate_record(null::public.%1$I, $1))
           where t.user_id = $2 and t.id = $3 and t.rev = $4 returning t.rev', tbl, cols)
        into rev using row_data, uid, id, (item ->> 'base')::bigint;
      end if;

      if rev is not null then
        status := 'saved';
      else
        execute format('select to_jsonb(t) - ''user_id'' from public.%I t
          where t.user_id = $1 and t.id = $2', tbl)
        into current using uid, id;
      end if;
    exception
      -- Um registro inválido não pode impedir o envio dos outros.
      when data_exception or integrity_constraint_violation then
        status := 'rejected';
        rev := null;
    end;
    return next;
  end loop;
end;
$$;

revoke all on function public.pull_changes(bigint, integer) from public, anon;
revoke all on function public.push_changes(jsonb) from public, anon;
grant execute on function public.pull_changes(bigint, integer) to authenticated;
grant execute on function public.push_changes(jsonb) to authenticated;

-- ---------- Arquivos ----------

-- Bucket privado. Cada usuário só alcança a pasta com o próprio ID:
-- <usuário>/<livro>.pdf e <usuário>/<livro>.jpg (capa).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('books', 'books', false, 52428800, array['application/pdf', 'image/jpeg']);

create policy "ler os próprios arquivos" on storage.objects for select to authenticated
  using (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "enviar os próprios arquivos" on storage.objects for insert to authenticated
  with check (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "apagar os próprios arquivos" on storage.objects for delete to authenticated
  using (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
