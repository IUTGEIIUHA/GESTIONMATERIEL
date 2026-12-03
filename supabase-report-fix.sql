-- Correctif du formulaire de signalement.
-- La table reports possède details (limité à 300 caractères) et les colonnes
-- détaillées sont ajoutées par supabase-navigation.sql.

grant usage on schema public to authenticated;
grant select, insert on public.reports to authenticated;

drop policy if exists "staff create reports" on public.reports;
create policy "staff create reports" on public.reports
for insert to authenticated
with check (public.is_staff() and created_by=(select auth.uid()));

-- Aligner la limite de raison du formulaire avec la contrainte existante
-- de details : <= 300 caractères. Aucun enregistrement n'est supprimé.
