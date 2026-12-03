-- Matériel IUT — schéma Supabase (à exécuter dans SQL Editor du projet)
-- Authentification et autorisations côté serveur. Ne jamais utiliser la clé service_role dans le navigateur.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  role text not null default 'student' check (role in ('guest','student','professor','admin')),
  approved boolean not null default true,
  blocked boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text unique not null check (char_length(name) between 1 and 30),
  created_at timestamptz not null default now()
);
create table if not exists public.site_settings (
  id integer primary key default 1 check (id = 1),
  guests_blocked boolean not null default false,
  approval_required boolean not null default false,
  maintenance boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.allowed_identifiers (
  identifier text primary key check (char_length(identifier) between 1 and 100),
  created_at timestamptz not null default now()
);
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  name text not null default '????' check (char_length(name) <= 100),
  room text not null default '????' check (char_length(room) <= 30),
  photo_path text,
  taken_by uuid not null references public.profiles(id),
  taken_at timestamptz not null default now(),
  status text not null default 'out' check (status in ('out','returned')),
  returned_by uuid references public.profiles(id),
  returned_at timestamptz
);
create table if not exists public.logs (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('Pris','Rangé')),
  item_id uuid references public.items(id) on delete set null,
  item_name text not null,
  room text not null,
  actor_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 100),
  details text not null default '' check (char_length(details) <= 300),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

insert into public.rooms(name) values ('LIBRE'),('B21'),('B15') on conflict (name) do nothing;
insert into public.site_settings(id) values (1) on conflict (id) do nothing;

create or replace function public.current_role()
returns text language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = (select auth.uid()) and not p.blocked
$$;
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_role() in ('admin','professor'), false)
$$;
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_role() = 'admin', false)
$$;
create or replace function public.profile_is_active()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and not p.blocked and p.approved)
$$;

-- Création du profil après inscription Auth. Les comptes invités Supabase sont tagués is_anonymous.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  requested_name text;
  campus_id text;
  must_approve boolean;
  allow_count integer;
begin
  requested_name := left(trim(coalesce(new.raw_user_meta_data->>'display_name','')),60);
  if requested_name = '' then requested_name := 'Utilisateur'; end if;
  if coalesce((new.raw_app_meta_data->>'provider') = 'anonymous', false)
     or coalesce((new.raw_user_meta_data->>'is_anonymous')::boolean, false) then
    insert into public.profiles(id,display_name,role,approved) values(new.id,requested_name,'guest',true);
  else
    campus_id := trim(coalesce(new.raw_user_meta_data->>'campus_id',''));
    select count(*) into allow_count from public.allowed_identifiers;
    if allow_count > 0 and not exists(select 1 from public.allowed_identifiers a where lower(a.identifier)=lower(campus_id)) then
      raise exception 'Identifiant IUT non autorisé';
    end if;
    select approval_required into must_approve from public.site_settings where id=1;
    insert into public.profiles(id,display_name,role,approved) values(new.id,requested_name,'student',not coalesce(must_approve,false));
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.site_settings enable row level security;
alter table public.allowed_identifiers enable row level security;
alter table public.items enable row level security;
alter table public.logs enable row level security;
alter table public.reports enable row level security;

drop policy if exists "profiles visible to self or staff" on public.profiles;
create policy "profiles visible to self or staff" on public.profiles for select to authenticated using (id=(select auth.uid()) or public.is_staff());
drop policy if exists "rooms visible to active users" on public.rooms;
create policy "rooms visible to active users" on public.rooms for select to authenticated using (public.profile_is_active());
drop policy if exists "staff manage rooms" on public.rooms;
create policy "staff manage rooms" on public.rooms for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "settings visible to authenticated" on public.site_settings;
create policy "settings visible to authenticated" on public.site_settings for select to authenticated using (true);
drop policy if exists "settings admin update" on public.site_settings;
create policy "settings admin update" on public.site_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "items visible to active users" on public.items;
create policy "items visible to active users" on public.items for select to authenticated using (public.profile_is_active());
drop policy if exists "logs visible by role" on public.logs;
create policy "logs visible by role" on public.logs for select to authenticated using (
  public.profile_is_active() and (public.is_staff() or (actor_id=(select auth.uid()) and created_at >= date_trunc('day',now())))
);
drop policy if exists "reports visible to staff" on public.reports;
create policy "reports visible to staff" on public.reports for select to authenticated using (public.is_staff());
drop policy if exists "staff create reports" on public.reports;
create policy "staff create reports" on public.reports for insert to authenticated with check (public.is_staff() and created_by=(select auth.uid()));
drop policy if exists "admin delete reports" on public.reports;
create policy "admin delete reports" on public.reports for delete to authenticated using (public.is_admin());
-- allowed_identifiers n'est accessible qu'aux fonctions SQL privilégiées.

create or replace function public.take_item(p_name text, p_room text, p_photo_path text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid; person_name text; blocked_guests boolean;
begin
  if not public.profile_is_active() then raise exception 'Compte non autorisé ou en attente'; end if;
  select guests_blocked into blocked_guests from public.site_settings where id=1;
  if public.current_role()='guest' and coalesce(blocked_guests,false) then raise exception 'Les invités sont bloqués'; end if;
  select display_name into person_name from public.profiles where id=(select auth.uid());
  insert into public.items(name,room,photo_path,taken_by) values(coalesce(nullif(trim(p_name),''),'????'),coalesce(nullif(trim(p_room),''),'????'),p_photo_path,(select auth.uid())) returning id into new_id;
  insert into public.logs(action,item_id,item_name,room,actor_id) select 'Pris',new_id,name,room,(select auth.uid()) from public.items where id=new_id;
  return new_id;
end $$;
create or replace function public.return_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare item_row public.items%rowtype;
begin
  if not public.profile_is_active() then raise exception 'Compte non autorisé ou en attente'; end if;
  select * into item_row from public.items where id=p_item_id and status='out' for update;
  if not found then raise exception 'Cet objet est déjà rangé ou introuvable'; end if;
  update public.items set status='returned',returned_by=(select auth.uid()),returned_at=now() where id=p_item_id;
  insert into public.logs(action,item_id,item_name,room,actor_id) values('Rangé',item_row.id,item_row.name,item_row.room,(select auth.uid()));
end $$;
create or replace function public.update_site_setting(p_key text,p_value boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  if p_key not in ('guests_blocked','approval_required','maintenance') then raise exception 'Réglage inconnu'; end if;
  execute format('update public.site_settings set %I=$1,updated_at=now() where id=1',p_key) using p_value;
end $$;
create or replace function public.approve_profile(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Professeur requis'; end if;
  update public.profiles set approved=true where id=p_user_id;
end $$;
create or replace function public.set_profile_role(p_user_id uuid,p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  if p_role not in ('student','professor','admin') then raise exception 'Rôle invalide'; end if;
  update public.profiles set role=p_role where id=p_user_id;
end $$;
create or replace function public.set_profile_blocked(p_user_id uuid,p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  if p_user_id=(select auth.uid()) then raise exception 'Vous ne pouvez pas bloquer votre propre compte'; end if;
  update public.profiles set blocked=p_blocked where id=p_user_id;
end $$;
create or replace function public.add_allowed_identifier(p_identifier text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  insert into public.allowed_identifiers(identifier) values(trim(p_identifier)) on conflict do nothing;
end $$;
create or replace function public.remove_allowed_identifier(p_identifier text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrateur requis'; end if;
  delete from public.allowed_identifiers where identifier=p_identifier;
end $$;

-- Autorisations RPC explicites pour les utilisateurs authentifiés.
grant execute on function public.current_role() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.profile_is_active() to authenticated;
grant execute on function public.take_item(text,text,text) to authenticated;
grant execute on function public.return_item(uuid) to authenticated;
grant execute on function public.update_site_setting(text,boolean) to authenticated;
grant execute on function public.approve_profile(uuid) to authenticated;
grant execute on function public.set_profile_role(uuid,text) to authenticated;
grant execute on function public.set_profile_blocked(uuid,boolean) to authenticated;
grant execute on function public.add_allowed_identifier(text) to authenticated;
grant execute on function public.remove_allowed_identifier(text) to authenticated;

-- Photos privées (optionnelles). Supabase Storage → bucket privé `equipment-photos`.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('equipment-photos','equipment-photos',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=2097152,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "authenticated read equipment photos" on storage.objects;
create policy "authenticated read equipment photos" on storage.objects for select to authenticated using (bucket_id='equipment-photos' and public.profile_is_active());
drop policy if exists "authenticated upload own equipment photos" on storage.objects;
create policy "authenticated upload own equipment photos" on storage.objects for insert to authenticated with check (bucket_id='equipment-photos' and (storage.foldername(name))[1]=(select auth.uid())::text and public.profile_is_active());

-- Initialiser le premier administrateur après avoir créé un compte et vérifié son UUID dans Authentication → Users.
-- Remplacer UUID_DU_COMPTE par l'UUID réel, puis exécuter séparément :
-- update public.profiles set role='admin', approved=true where id='UUID_DU_COMPTE';
