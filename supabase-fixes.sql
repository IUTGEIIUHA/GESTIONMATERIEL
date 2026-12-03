-- Correctifs Supabase pour l'application Matériel IUT.
-- À exécuter une seule fois dans le SQL Editor après le schéma initial.
-- Cela ne supprime aucune donnée existante.

-- Le navigateur doit avoir les droits SQL de base ; RLS continue de limiter les lignes/actions.
grant usage on schema public to authenticated;
grant select on public.profiles, public.site_settings, public.rooms, public.items, public.logs, public.reports to authenticated;
grant insert, delete on public.rooms to authenticated;
grant insert, delete on public.reports to authenticated;

-- Supabase stocke le marqueur d'utilisateur anonyme sur auth.users.is_anonymous.
-- Le détecter avant d'exiger une adresse e-mail évite l'échec du profil invité.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  account_email text;
  requested_name text;
  must_approve boolean;
  allow_count integer;
begin
  if coalesce(new.is_anonymous, false)
     or coalesce((new.raw_app_meta_data->>'provider') = 'anonymous', false)
     or coalesce((new.raw_user_meta_data->>'is_anonymous')::boolean, false) then
    requested_name := left(trim(coalesce(new.raw_user_meta_data->>'display_name','Invité')),60);
    if requested_name = '' then requested_name := 'Invité'; end if;
    insert into public.profiles(id,display_name,role,approved)
    values(new.id,requested_name,'guest',true)
    on conflict (id) do nothing;
    return new;
  end if;

  account_email := lower(trim(coalesce(new.email,'')));
  if account_email = '' then raise exception 'Une adresse e-mail est requise'; end if;
  select count(*) into allow_count from public.allowed_identifiers;
  if allow_count > 0 and not exists (
    select 1 from public.allowed_identifiers a where lower(trim(a.identifier))=account_email
  ) then
    raise exception 'Cette adresse e-mail n’est pas autorisée';
  end if;
  select approval_required into must_approve from public.site_settings where id=1;
  insert into public.profiles(id,display_name,role,approved)
  values(new.id,left(account_email,60),'student',not coalesce(must_approve,false))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
