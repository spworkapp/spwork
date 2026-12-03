-- SP WORK : table « affaires » de l'app Commercial.
-- À exécuter une seule fois dans Supabase : SQL Editor > New query > coller ce texte > Run.
-- Le script ne touche à aucune table existante et peut être relancé sans risque.
--
-- Même forme que les autres tables de SP WORK : un identifiant, la fiche complète en JSON, la date de mise à jour,
-- plus deux colonnes qui servent au tri (l'état de l'affaire et sa date de référence).
-- Accès : uniquement les comptes « bureau » actifs, en lecture comme en écriture. Les chauffeurs ne voient rien.

create table if not exists public.affaires (
  id   text primary key,
  data jsonb not null default '{}'::jsonb,
  maj  timestamptz not null default now(),
  etat text not null default '',
  date text not null default ''
);
create index if not exists affaires_etat_idx on public.affaires (etat);
create index if not exists affaires_date_idx on public.affaires (date);

alter table public.affaires enable row level security;

drop policy if exists "affaires : bureau seulement" on public.affaires;
create policy "affaires : bureau seulement" on public.affaires
  for all to authenticated
  using      (exists (select 1 from public.profils p where p.id::text = auth.uid()::text and p.role = 'bureau' and coalesce(p.actif, false)))
  with check (exists (select 1 from public.profils p where p.id::text = auth.uid()::text and p.role = 'bureau' and coalesce(p.actif, false)));

grant select, insert, update, delete on public.affaires to authenticated;

-- mises à jour en direct d'un poste à l'autre
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'affaires') then
    alter publication supabase_realtime add table public.affaires;
  end if;
end $$;
