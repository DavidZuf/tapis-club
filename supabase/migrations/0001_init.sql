-- Tapis Club : schéma complet. À coller une seule fois dans Supabase > SQL Editor > Run.
create extension if not exists pgcrypto with schema extensions;

-- 1. Tous les documents de l'app (joueurs, soirées, souvenirs, planning, table en ligne…)
create table if not exists public.docs (
  path text primary key,
  collection text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists docs_collection_idx on public.docs (collection);
alter table public.docs replica identity full;

-- 2. Réglages secrets du club (code, admin) : aucun accès depuis le site
create table if not exists public.club_config (
  id int primary key default 1,
  code_hash text not null,
  admin_slot text
);

-- 3. Le paquet de Gégé : aucun accès depuis le site, seul le croupier le lit
create table if not exists public.secret_hand (
  id int primary key default 1,
  hand_no int not null,
  deck jsonb not null,
  hole jsonb not null
);

-- 4. Les cartes de chaque joueur : chacun ne voit que les siennes
create table if not exists public.hole_cards (
  slot text primary key,
  uid uuid,
  hand_no int not null,
  cards jsonb not null
);

alter table public.docs enable row level security;
alter table public.club_config enable row level security;
alter table public.secret_hand enable row level security;
alter table public.hole_cards enable row level security;

create or replace function public.my_slot() returns text
language sql stable security definer set search_path = public as $$
  select split_part(path, '/', 2) from docs
  where collection = 'players' and data->>'uid' = auth.uid()::text limit 1
$$;
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_slot() is not null
$$;
create or replace function public.am_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select admin_slot from club_config where id = 1) = public.my_slot(), false)
$$;

-- Lecture : membres du club. Les cartes joueurs sont visibles de tout compte connecté (pour choisir sa carte).
drop policy if exists docs_read on public.docs;
create policy docs_read on public.docs for select to authenticated
  using (collection = 'players' or public.is_member());

-- Écriture : membres, sauf la table en ligne et ses résultats (réservés à Gégé)
drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert to authenticated
  with check (public.is_member() and collection not in ('players','online','onlineResults'));
drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated
  using (public.is_member() and (collection not in ('players','online','onlineResults')
         or (collection = 'players' and (data->>'uid' = auth.uid()::text or public.am_admin()))))
  with check (collection not in ('online','onlineResults')
         and (collection <> 'players' or data->>'uid' = auth.uid()::text or public.am_admin()));
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete to authenticated
  using (public.is_member() and collection not in ('players','online','onlineResults'));

drop policy if exists hole_read on public.hole_cards;
create policy hole_read on public.hole_cards for select to authenticated using (uid = auth.uid());

-- Fonctions appelées par le site
create or replace function public.check_code(p_code text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists(select 1 from club_config where id = 1
    and code_hash = encode(extensions.digest(upper(trim(p_code)), 'sha256'), 'hex'))
$$;

create or replace function public.claim_player(p_slot text, p_code text, p_profile jsonb) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare cur jsonb; mine text;
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  if not public.check_code(p_code) then raise exception 'mauvais code'; end if;
  if p_slot !~ '^[a-z0-9-]{1,40}$' then raise exception 'nom invalide'; end if;
  mine := public.my_slot();
  if mine is not null and mine <> p_slot then raise exception 'tu as déjà une carte'; end if;
  select data into cur from docs where path = 'players/' || p_slot for update;
  if cur is not null and cur->>'uid' is not null and cur->>'uid' <> auth.uid()::text then
    raise exception 'carte déjà prise';
  end if;
  insert into docs(path, collection, data, updated_at)
  values ('players/' || p_slot, 'players',
          coalesce(cur, '{}'::jsonb) || (p_profile - 'uid') || jsonb_build_object('uid', auth.uid()::text), now())
  on conflict (path) do update set data = excluded.data, updated_at = now();
  return p_slot;
end $$;

create or replace function public.set_code(p_code text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.am_admin() then raise exception 'réservé à l''admin'; end if;
  if length(trim(p_code)) < 3 then raise exception 'trop court'; end if;
  update club_config set code_hash = encode(extensions.digest(upper(trim(p_code)), 'sha256'), 'hex') where id = 1;
end $$;

create or replace function public.free_player(p_slot text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.am_admin() then raise exception 'réservé à l''admin'; end if;
  update docs set data = jsonb_strip_nulls(jsonb_build_object('name', data->'name', 'photo', data->'photo')), updated_at = now()
  where path = 'players/' || p_slot;
end $$;

grant execute on function public.check_code(text), public.claim_player(text, text, jsonb),
  public.set_code(text), public.free_player(text), public.am_admin(), public.is_member(), public.my_slot() to authenticated;

-- Temps réel
do $$ begin
  begin alter publication supabase_realtime add table public.docs; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.hole_cards; exception when duplicate_object then null; end;
end $$;

-- Photos (souvenirs, photos de soirée, nouvelles têtes)
insert into storage.buckets (id, name, public) values ('photos', 'photos', true)
on conflict (id) do nothing;
drop policy if exists photos_upload on storage.objects;
create policy photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.is_member());

-- Données de départ : code TAPIS, admin David Zuf, les 7 cartes avec leur portrait
insert into club_config (id, code_hash, admin_slot)
values (1, encode(extensions.digest('TAPIS', 'sha256'), 'hex'), 'david-zuf')
on conflict (id) do nothing;

insert into docs (path, collection, data) values
  ('players/antoine', 'players', '{"name":"Antoine","photo":"/portraits/antoine.jpg"}'),
  ('players/david-shedo', 'players', '{"name":"David Shedo","photo":"/portraits/david-shedo.jpg"}'),
  ('players/david-zuf', 'players', '{"name":"David Zuf","photo":"/portraits/david-zuf.jpg"}'),
  ('players/hugo', 'players', '{"name":"Hugo","photo":"/portraits/hugo.jpg"}'),
  ('players/anoufa', 'players', '{"name":"Anoufa","photo":"/portraits/anoufa.jpg"}'),
  ('players/ouri', 'players', '{"name":"Houri","photo":"/portraits/ouri.jpg"}'),
  ('players/massoud', 'players', '{"name":"Massoud","photo":"/portraits/massoud.jpg"}')
on conflict (path) do nothing;
