-- Application des quatre politiques de blocage, enrichissement des signalements,
-- vérification/auteur, photos et dernière connexion des comptes.
-- À exécuter une fois dans Supabase SQL Editor.

alter table public.site_settings add column if not exists unverified_blocked boolean not null default false;
alter table public.site_settings add column if not exists students_blocked boolean not null default false;
alter table public.site_settings add column if not exists full_block boolean not null default false;
alter table public.logs add column if not exists verified_at timestamptz;
alter table public.logs add column if not exists verified_by uuid references public.profiles(id) on delete set null;
alter table public.logs add column if not exists verified_by_name text;
alter table public.logs add column if not exists returned_by uuid references public.profiles(id) on delete set null;
alter table public.logs add column if not exists returned_at timestamptz;
alter table public.reports add column if not exists item_id uuid references public.items(id) on delete set null;
alter table public.reports add column if not exists reason text;
alter table public.reports add column if not exists item_name text;
alter table public.reports add column if not exists room text;
alter table public.reports add column if not exists action text;
alter table public.reports add column if not exists actor_name text;
update public.reports set reason=coalesce(reason,details,''), item_name=coalesce(item_name,title,'????'), room=coalesce(room,'????'), action=coalesce(action,'Pris'), actor_name=coalesce(actor_name,'Utilisateur') where reason is null or item_name is null or room is null or action is null or actor_name is null;

-- Les réglages non sensibles permettent de masquer l'accès invité avant authentification.
grant select on public.site_settings to anon;
drop policy if exists "public may read access switches" on public.site_settings;
create policy "public may read access switches" on public.site_settings for select to anon using (true);

create or replace function public.profile_is_active()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select not p.blocked and (
      p.role='admin' or (
        p.approved and not coalesce(s.full_block,false)
        and not (p.role='student' and coalesce(s.students_blocked,false))
        and not (p.role='guest' and coalesce(s.guests_blocked,false))
        and not (p.role='pending_student' and coalesce(s.unverified_blocked,false))
      )
    )
    from public.profiles p cross join public.site_settings s
    where p.id=(select auth.uid()) and s.id=1
  ),false)
$$;
grant execute on function public.profile_is_active() to authenticated;

create or replace function public.update_site_setting(p_key text,p_value boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_key not in ('guests_blocked','unverified_blocked','students_blocked','full_block') then raise exception 'Réglage inconnu'; end if;
  if p_key='full_block' then
    if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  elsif not public.is_staff() then raise exception 'Accès professeur requis';
  end if;
  update public.site_settings set guests_blocked=case when p_key='guests_blocked' then p_value else guests_blocked end,
    unverified_blocked=case when p_key='unverified_blocked' then p_value else unverified_blocked end,
    students_blocked=case when p_key='students_blocked' then p_value else students_blocked end,
    full_block=case when p_key='full_block' then p_value else full_block end, updated_at=now() where id=1;
  -- Invalidate and remove all existing guest sessions on guest lock. Pending students are deliberately retained.
  if p_key='guests_blocked' and p_value then
    delete from auth.users u using public.profiles p where p.id=u.id and p.role='guest';
  end if;
end $$;
grant execute on function public.update_site_setting(text,boolean) to authenticated;

create or replace function public.admin_list_accounts()
returns table(id uuid,display_name text,role text,approved boolean,blocked boolean,created_at timestamptz,last_sign_in_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  return query select p.id,p.display_name,p.role,p.approved,p.blocked,p.created_at,u.last_sign_in_at
  from public.profiles p join auth.users u on u.id=p.id where p.role<>'guest' order by p.created_at desc;
end $$;
grant execute on function public.admin_list_accounts() to authenticated;
revoke all on function public.admin_list_accounts() from public,anon;

create or replace function public.verify_equipment_log(p_log_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare verifier text;
begin
  if not public.is_staff() then raise exception 'Accès professeur requis'; end if;
  select display_name into verifier from public.profiles where id=(select auth.uid());
  update public.logs set verified_at=now(),verified_by=(select auth.uid()),verified_by_name=coalesce(verifier,'Personnel') where id=p_log_id;
  if not found then raise exception 'Journal introuvable'; end if;
end $$;
grant execute on function public.verify_equipment_log(uuid) to authenticated;
revoke all on function public.verify_equipment_log(uuid) from public,anon;

create or replace function public.delete_equipment_log(p_log_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare row_log public.logs%rowtype;
begin
  if not public.profile_is_active() then raise exception 'Accès non autorisé'; end if;
  select * into row_log from public.logs where id=p_log_id for update;
  if not found then raise exception 'Journal introuvable'; end if;
  if not public.is_admin() and (public.current_role()<>'student' or row_log.actor_id<>(select auth.uid())) then raise exception 'Vous pouvez supprimer uniquement vos emprunts'; end if;
  delete from public.reports where item_id=row_log.item_id;
  delete from public.logs where id=row_log.id;
  if row_log.item_id is not null then delete from public.items where id=row_log.item_id; end if;
end $$;
grant execute on function public.delete_equipment_log(uuid) to authenticated;
revoke all on function public.delete_equipment_log(uuid) from public,anon;

create or replace function public.admin_delete_profile(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  if p_user_id=(select auth.uid()) then raise exception 'Vous ne pouvez pas supprimer votre propre compte'; end if;
  delete from auth.users where id=p_user_id;
  if not found then raise exception 'Compte introuvable'; end if;
end $$;
grant execute on function public.admin_delete_profile(uuid) to authenticated;
revoke all on function public.admin_delete_profile(uuid) from public,anon;

-- RLS staff selects already apply; these grants are needed by the report UI.
grant select,insert,delete on public.reports to authenticated;
