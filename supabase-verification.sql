-- Migration: comptes nouvellement inscrits en attente de vérification.
-- Exécuter dans Supabase SQL Editor après les autres migrations. Sans suppression de données.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('guest','pending_student','student','professor','admin'));

-- Les comptes étudiants existants non approuvés deviennent explicitement des comptes en attente.
update public.profiles set role='pending_student' where role='student' and approved=false;

-- Toute nouvelle inscription par e-mail attend une validation manuelle.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare account_email text; requested_name text; allow_count integer;
begin
  if coalesce(new.is_anonymous,false)
     or coalesce((new.raw_app_meta_data->>'provider')='anonymous',false)
     or coalesce((new.raw_user_meta_data->>'is_anonymous')::boolean,false) then
    requested_name:=left(trim(coalesce(new.raw_user_meta_data->>'display_name','Invité')),60);
    if requested_name='' then requested_name:='Invité'; end if;
    insert into public.profiles(id,display_name,role,approved)
    values(new.id,requested_name,'guest',true)
    on conflict(id) do nothing;
    return new;
  end if;

  account_email:=lower(trim(coalesce(new.email,'')));
  if account_email='' then raise exception 'Une adresse e-mail est requise'; end if;
  select count(*) into allow_count from public.allowed_identifiers;
  if allow_count>0 and not exists (
    select 1 from public.allowed_identifiers a where lower(trim(a.identifier))=account_email
  ) then raise exception 'Cette adresse e-mail n’est pas autorisée'; end if;
  insert into public.profiles(id,display_name,role,approved)
  values(new.id,left(account_email,60),'pending_student',false)
  on conflict(id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Le personnel voit les profils d'étudiants en attente, mais les invités restent masqués.
drop policy if exists "profiles visible to self or staff" on public.profiles;
create policy "profiles visible to self or staff" on public.profiles for select to authenticated
using (id=(select auth.uid()) or (public.is_staff() and role <> 'guest'));

grant execute on function public.approve_profile(uuid) to authenticated;
create or replace function public.approve_profile(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Accès professeur requis'; end if;
  update public.profiles
  set role=case when role='pending_student' then 'student' else role end,
      approved=true
  where id=p_user_id and role <> 'guest';
  if not found then raise exception 'Compte étudiant introuvable'; end if;
end $$;

-- Seuls les administrateurs peuvent activer/désactiver la maintenance.
create or replace function public.update_site_setting(p_key text,p_value boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_key not in ('guests_blocked','approval_required','maintenance') then raise exception 'Réglage inconnu'; end if;
  if p_key='maintenance' then
    if not public.is_admin() then raise exception 'La maintenance est réservée à l’administrateur'; end if;
  elsif not public.is_staff() then
    raise exception 'Accès professeur requis';
  end if;
  execute format('update public.site_settings set %I=$1,updated_at=now() where id=1',p_key) using p_value;
end $$;
grant execute on function public.update_site_setting(text,boolean) to authenticated;
