-- Migration: vérification et suppression de journaux et comptes utilisateurs.
-- À exécuter dans Supabase SQL Editor après supabase-log-admin.sql.
-- Les droits sont vérifiés côté base ; les appels directs depuis un navigateur
-- ne peuvent pas contourner les règles de rôle.

alter table public.logs add column if not exists verified_at timestamptz;
alter table public.logs add column if not exists verified_by uuid references public.profiles(id) on delete set null;
alter table public.logs add column if not exists verified_by_name text;

create or replace function public.verify_equipment_log(p_log_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare verifier_name text;
begin
  if not public.is_staff() then raise exception 'Accès professeur requis'; end if;
  select display_name into verifier_name from public.profiles where id=(select auth.uid());
  update public.logs
  set verified_at=now(), verified_by=(select auth.uid()), verified_by_name=coalesce(verifier_name,'Personnel')
  where id=p_log_id;
  if not found then raise exception 'Ligne de journal introuvable'; end if;
end $$;

grant execute on function public.verify_equipment_log(uuid) to authenticated;
revoke all on function public.verify_equipment_log(uuid) from public, anon;

create or replace function public.delete_equipment_log(p_log_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare log_row public.logs%rowtype;
begin
  if not public.profile_is_active() then raise exception 'Compte actif requis'; end if;
  select * into log_row from public.logs where id=p_log_id for update;
  if not found then raise exception 'Ligne de journal introuvable'; end if;
  if not public.is_admin() and (public.current_role()<>'student' or log_row.actor_id<>(select auth.uid())) then
    raise exception 'Vous pouvez supprimer uniquement vos propres emprunts';
  end if;
  delete from public.reports where item_id=log_row.item_id;
  delete from public.logs where id=log_row.id;
  if log_row.item_id is not null then delete from public.items where id=log_row.item_id; end if;
end $$;

grant execute on function public.delete_equipment_log(uuid) to authenticated;
revoke all on function public.delete_equipment_log(uuid) from public, anon;

create or replace function public.admin_delete_profile(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  if p_user_id=(select auth.uid()) then raise exception 'Vous ne pouvez pas supprimer votre propre compte ici'; end if;
  if not exists(select 1 from public.profiles where id=p_user_id) then raise exception 'Compte introuvable'; end if;
  delete from auth.users where id=p_user_id;
end $$;

grant execute on function public.admin_delete_profile(uuid) to authenticated;
revoke all on function public.admin_delete_profile(uuid) from public, anon;
