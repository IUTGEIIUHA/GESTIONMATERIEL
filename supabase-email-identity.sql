-- Migration: l'adresse e-mail est aussi l'identifiant autorisé et le nom affiché.
-- À exécuter dans Supabase SQL Editor après le schéma initial.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  account_email text;
  must_approve boolean;
  allow_count integer;
begin
  account_email := lower(trim(coalesce(new.email,'')));
  if account_email = '' then raise exception 'Une adresse e-mail est requise'; end if;

  if coalesce((new.raw_app_meta_data->>'provider') = 'anonymous', false)
     or coalesce((new.raw_user_meta_data->>'is_anonymous')::boolean, false) then
    insert into public.profiles(id,display_name,role,approved)
    values(new.id,left(coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'),''),'Invité'),60),'guest',true);
  else
    select count(*) into allow_count from public.allowed_identifiers;
    if allow_count > 0 and not exists (
      select 1 from public.allowed_identifiers a where lower(trim(a.identifier))=account_email
    ) then
      raise exception 'Cette adresse e-mail n’est pas autorisée à créer un compte';
    end if;
    select approval_required into must_approve from public.site_settings where id=1;
    insert into public.profiles(id,display_name,role,approved)
    values(new.id,left(account_email,60),'student',not coalesce(must_approve,false));
  end if;
  return new;
end $$;
