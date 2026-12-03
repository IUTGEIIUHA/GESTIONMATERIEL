-- Migration: onglets, signalements détaillés et droits des professeurs.
-- À exécuter dans Supabase SQL Editor après les migrations précédentes.
-- Modifie la structure sans supprimer les données existantes.

alter table public.reports add column if not exists reason text;
alter table public.reports add column if not exists item_name text;
alter table public.reports add column if not exists room text;
alter table public.reports add column if not exists action text;
alter table public.reports add column if not exists actor_name text;

update public.reports
set reason = coalesce(reason, details, 'Ancien signalement'),
    item_name = coalesce(item_name, title, '????'),
    room = coalesce(room, '????'),
    action = coalesce(action, 'Pris'),
    actor_name = coalesce(actor_name, 'Utilisateur')
where reason is null or item_name is null or room is null or action is null or actor_name is null;

-- Les professeurs peuvent régler les protections, mais pas gérer les promotions.
create or replace function public.update_site_setting(p_key text, p_value boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Accès professeur requis'; end if;
  if p_key not in ('guests_blocked','approval_required','maintenance') then raise exception 'Réglage inconnu'; end if;
  execute format('update public.site_settings set %I=$1,updated_at=now() where id=1', p_key) using p_value;
end $$;
grant execute on function public.update_site_setting(text, boolean) to authenticated;

grant select, insert, delete on public.reports to authenticated;
-- RLS des politiques déjà créées dans supabase-schema.sql reste active.
