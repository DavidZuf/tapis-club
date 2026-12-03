-- Tapis Club : le code du club + sa carte suffisent, depuis n'importe quel appareil.
-- Une carte peut être liée à plusieurs téléphones/ordis (data.uids).
-- À coller dans Supabase > SQL Editor > Run (après 0001).

create or replace function public.my_slot() returns text
language sql stable security definer set search_path = public as $$
  select split_part(path, '/', 2) from docs
  where collection = 'players'
    and (data->>'uid' = auth.uid()::text or coalesce(data->'uids', '[]'::jsonb) ? auth.uid()::text)
  limit 1
$$;

-- Écriture sur sa propre carte, depuis n'importe lequel de ses appareils
drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated
  using (public.is_member() and (collection not in ('players','online','onlineResults')
         or (collection = 'players' and (split_part(path, '/', 2) = public.my_slot() or public.am_admin()))))
  with check (collection not in ('online','onlineResults')
         and (collection <> 'players' or split_part(path, '/', 2) = public.my_slot() or public.am_admin()));

-- Les cartes de poker : visibles sur tous les appareils du joueur
drop policy if exists hole_read on public.hole_cards;
create policy hole_read on public.hole_cards for select to authenticated using (slot = public.my_slot());

-- Prendre sa carte : la première fois on crée le profil, ensuite on ajoute juste l'appareil
create or replace function public.claim_player(p_slot text, p_code text, p_profile jsonb) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare cur jsonb; mine text; me text := auth.uid()::text; uids jsonb;
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  if not public.check_code(p_code) then raise exception 'mauvais code'; end if;
  if p_slot !~ '^[a-z0-9-]{1,40}$' then raise exception 'nom invalide'; end if;
  mine := public.my_slot();
  if mine is not null and mine <> p_slot then raise exception 'cet appareil est déjà lié à une autre carte'; end if;
  select data into cur from docs where path = 'players/' || p_slot for update;
  uids := coalesce(cur->'uids', '[]'::jsonb);
  if cur ? 'uid' and not uids ? (cur->>'uid') then uids := uids || to_jsonb(cur->>'uid'); end if;
  if not uids ? me then uids := uids || to_jsonb(me); end if;
  if cur is not null and jsonb_array_length(coalesce(cur->'uids', '[]'::jsonb)) + (case when cur ? 'uid' then 1 else 0 end) > 0 then
    -- carte déjà signée : on garde le profil, on ajoute l'appareil
    update docs set data = cur || jsonb_build_object('uids', uids), updated_at = now() where path = 'players/' || p_slot;
  else
    insert into docs(path, collection, data, updated_at)
    values ('players/' || p_slot, 'players',
            coalesce(cur, '{}'::jsonb) || (p_profile - 'uid' - 'uids') || jsonb_build_object('uid', me, 'uids', uids), now())
    on conflict (path) do update set data = excluded.data, updated_at = now();
  end if;
  return p_slot;
end $$;

-- Quitter sa carte sur cet appareil (bouton « Ce n'est pas moi »)
create or replace function public.leave_player() returns void
language plpgsql security definer set search_path = public as $$
declare s text := public.my_slot(); me text := auth.uid()::text;
begin
  if s is null then return; end if;
  update docs set data = (data - 'uid') || jsonb_build_object('uids',
      coalesce((select jsonb_agg(x) from jsonb_array_elements_text(coalesce(data->'uids','[]'::jsonb)) x where x <> me), '[]'::jsonb))
    || case when data->>'uid' is not null and data->>'uid' <> me then jsonb_build_object('uid', data->>'uid') else '{}'::jsonb end
  where path = 'players/' || s;
end $$;

create or replace function public.free_player(p_slot text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.am_admin() then raise exception 'réservé à l''admin'; end if;
  update docs set data = jsonb_strip_nulls(jsonb_build_object('name', data->'name', 'photo', data->'photo')), updated_at = now()
  where path = 'players/' || p_slot;
end $$;

grant execute on function public.claim_player(text, text, jsonb), public.leave_player(), public.free_player(text) to authenticated;
