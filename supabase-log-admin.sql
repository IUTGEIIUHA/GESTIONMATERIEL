-- Regrouper chaque emprunt et son retour dans une seule ligne de journal.
-- Administration : effacement des journaux et suppression des comptes invités/en attente.
-- À exécuter dans Supabase SQL Editor après les migrations existantes.

alter table public.logs add column if not exists returned_by uuid;
alter table public.logs add column if not exists returned_at timestamptz;

-- Convertir les anciens journaux de retour en métadonnées sur la ligne de prise, puis enlever les doublons.
with return_events as (
  select distinct on (item_id) item_id, actor_id, created_at
  from public.logs
  where action='Rangé' and item_id is not null
  order by item_id, created_at desc
)
update public.logs loan
set action='Rangé', returned_by=ret.actor_id, returned_at=ret.created_at
from return_events ret
where loan.item_id=ret.item_id and loan.action='Pris';
delete from public.logs where action='Rangé';

-- Conserver une seule entrée de journal par équipement.
create unique index if not exists logs_one_row_per_item on public.logs(item_id) where item_id is not null;

-- Garder les journaux et les emprunts historiques, en anonymisant les références des comptes supprimés.
alter table public.items alter column taken_by drop not null;
alter table public.logs alter column actor_id drop not null;
alter table public.reports alter column created_by drop not null;
alter table public.items drop constraint if exists items_taken_by_fkey;
alter table public.items add constraint items_taken_by_fkey foreign key (taken_by) references public.profiles(id) on delete set null;
alter table public.logs drop constraint if exists logs_actor_id_fkey;
alter table public.logs add constraint logs_actor_id_fkey foreign key (actor_id) references public.profiles(id) on delete set null;
alter table public.logs drop constraint if exists logs_returned_by_fkey;
alter table public.logs add constraint logs_returned_by_fkey foreign key (returned_by) references public.profiles(id) on delete set null;
alter table public.reports drop constraint if exists reports_created_by_fkey;
alter table public.reports add constraint reports_created_by_fkey foreign key (created_by) references public.profiles(id) on delete set null;
alter table public.items drop constraint if exists items_returned_by_fkey;
alter table public.items add constraint items_returned_by_fkey foreign key (returned_by) references public.profiles(id) on delete set null;

-- Le retour complète la ligne existante au lieu de créer une seconde ligne.
create or replace function public.return_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare item_row public.items%rowtype;
begin
  if not public.profile_is_active() then raise exception 'Compte non autorisé ou en attente'; end if;
  select * into item_row from public.items where id=p_item_id and status='out' for update;
  if not found then raise exception 'Cet objet est déjà rangé ou introuvable'; end if;
  update public.items set status='returned',returned_by=(select auth.uid()),returned_at=now() where id=p_item_id;
  update public.logs set action='Rangé',returned_by=(select auth.uid()),returned_at=now()
    where item_id=p_item_id and action='Pris';
  if not found then
    insert into public.logs(action,item_id,item_name,room,actor_id,returned_by,returned_at)
    values('Rangé',item_row.id,item_row.name,item_row.room,item_row.taken_by,(select auth.uid()),now())
    on conflict (item_id) where item_id is not null do update
    set action='Rangé',returned_by=excluded.returned_by,returned_at=excluded.returned_at;
  end if;
end $$;
grant execute on function public.return_item(uuid) to authenticated;

-- Actualiser l'acteur enregistré sur le seul journal lors d'un emprunt.
create or replace function public.take_item(p_name text,p_room text,p_photo_path text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid; blocked_guests boolean;
begin
  if not public.profile_is_active() then raise exception 'Compte non autorisé ou en attente'; end if;
  select guests_blocked into blocked_guests from public.site_settings where id=1;
  if public.current_role()='guest' and coalesce(blocked_guests,false) then raise exception 'Les invités sont bloqués'; end if;
  insert into public.items(name,room,photo_path,taken_by)
  values(coalesce(nullif(trim(p_name),''),'????'),coalesce(nullif(trim(p_room),''),'????'),p_photo_path,(select auth.uid()))
  returning id into new_id;
  insert into public.logs(action,item_id,item_name,room,actor_id,created_at)
  select 'Pris',new_id,name,room,(select auth.uid()),taken_at from public.items where id=new_id;
  return new_id;
end $$;
grant execute on function public.take_item(text,text,text) to authenticated;

-- Élargir la politique de visibilité du journal : utilisateur impliqué dans l'emprunt ou le rangement.
drop policy if exists "logs visible by role" on public.logs;
create policy "logs visible by role" on public.logs for select to authenticated using (
  public.profile_is_active() and (public.is_staff() or ((actor_id=(select auth.uid()) or returned_by=(select auth.uid())) and created_at>=date_trunc('day',now())))
);
grant select, delete on public.logs to authenticated;

create or replace function public.admin_delete_all_logs()
returns integer language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  delete from public.logs;
  get diagnostics removed=row_count;
  return removed;
end $$;

create or replace function public.admin_cleanup_temporary_users()
returns integer language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  delete from auth.users u
  using public.profiles p
  where p.id=u.id and p.id<>(select auth.uid()) and p.role in ('guest','pending_student');
  get diagnostics removed=row_count;
  return removed;
end $$;

grant execute on function public.admin_delete_all_logs() to authenticated;
grant execute on function public.admin_cleanup_temporary_users() to authenticated;
revoke all on function public.admin_delete_all_logs() from public, anon;
revoke all on function public.admin_cleanup_temporary_users() from public, anon;
