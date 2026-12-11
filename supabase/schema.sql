-- ════════════════════════════════════════════════════════════════════════════
-- Mercaro POS — volledig databaseschema (Supabase), stand 11-12-2026.
--
-- Dit bestand beschrijft de database zoals hij NU is en vervangt de oude losse
-- migraties. Gebruik:
--   • Nieuwe/lege database opbouwen:  npx supabase db query --remote -f supabase/schema.sql
--   • Wijziging maken: pas dit bestand aan én voer alleen de wijziging (idempotent,
--     bijv. "add column if not exists") uit met db query. Nooit `db push` gebruiken.
--
-- Principes:
--   • Eén (onzichtbare) vestiging per account; alle data hangt aan store_id.
--   • RLS overal: een gebruiker ziet alleen data van vestigingen waarvan hij eigenaar is.
--   • Winkelwagens, geparkeerde bestellingen, thema en betaalterminal staan op het
--     apparaat zelf en dus niet in de database.
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists "uuid-ossp" with schema extensions;

-- ─── Vestiging ───────────────────────────────────────────────────────────────

create table if not exists public.stores (
  id          uuid primary key default extensions.uuid_generate_v4(),
  naam        text not null,
  aktief      boolean not null default true,
  aangemaakt  timestamptz not null default now(),
  owner_id    uuid references auth.users(id)
);

create or replace function public.user_owns_store(sid uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from stores where id = sid and owner_id = auth.uid())
$$;

create table if not exists public.store_settings (
  store_id      uuid primary key references public.stores(id) on delete cascade,
  bedrijfsnaam  text not null default 'Mijn POS',
  adres         text not null default '',
  postcode      text not null default '',
  plaats        text not null default '',
  telefoon      text not null default '',
  email         text not null default '',
  btw_nummer    text not null default '',
  kvk_nummer    text not null default '',
  logo_url      text,                       -- base64 data-URL (verkleind tot 512 px)
  bon_header    text not null default '',
  bon_footer    text not null default 'Bedankt voor uw bezoek!',
  bon_qr_url    text not null default '',
  btw_standaard integer not null default 9 check (btw_standaard in (9, 21))
);

-- ─── Assortiment ─────────────────────────────────────────────────────────────

create table if not exists public.categories (
  id        uuid primary key default extensions.uuid_generate_v4(),
  store_id  uuid not null references public.stores(id) on delete cascade,
  naam      text not null,
  kleur     text not null default '#F3F4F6',
  volgorde  integer not null default 0
);

create table if not exists public.products (
  id          uuid primary key default extensions.uuid_generate_v4(),
  store_id    uuid not null references public.stores(id) on delete cascade,
  naam        text not null,
  prijs       numeric not null,
  categorie   text not null default 'Overig',      -- = categories.naam
  prijs_type  text not null default 'stuk' check (prijs_type in ('stuk', 'kg')),
  btw         integer not null default 9 check (btw in (0, 9, 21)),
  kleur       text,
  aktief      boolean not null default true,       -- verwijderen = aktief false (verkopen blijven kloppen)
  bijgewerkt  timestamptz not null default now(),
  variaties   jsonb not null default '[]',         -- [{ id, naam, prijs }]
  extras      jsonb not null default '[]',         -- [{ id, naam, meerprijs }]
  keukenbon   boolean not null default false
);

create table if not exists public.discounts (
  id             uuid primary key default extensions.uuid_generate_v4(),
  store_id       uuid not null references public.stores(id) on delete cascade,
  naam           text not null,
  type           text not null check (type in ('stapel', 'gratis', 'percentage')),
  aantal_voor    integer,
  prijs_voor     numeric,
  koop_aantal    integer,
  gratis_aantal  integer,
  percentage     numeric,
  product_ids    uuid[] not null default '{}',
  van_datum      date,
  tot_datum      date,
  actief         boolean not null default true
);

create table if not exists public.employees (
  id         uuid primary key default extensions.uuid_generate_v4(),
  store_id   uuid not null references public.stores(id) on delete cascade,
  naam       text not null,
  initialen  text not null,
  kleur      text not null default '#3B82F6',
  rol        text not null default 'medewerker' check (rol in ('admin', 'medewerker')),
  aktief     boolean not null default true
);

create table if not exists public.promotions (
  id                 uuid primary key default extensions.uuid_generate_v4(),
  store_id           uuid not null references public.stores(id) on delete cascade,
  type               text not null check (type in ('afbeelding', 'video', 'tekst')),
  afbeelding         text,                         -- base64 data-URL (max 1600 px)
  video_url          text,                         -- 'opslag:<pad>' in bucket promo-media (oud: embed-link)
  tekst              text,
  achtergrond_kleur  text not null default '#1e293b',
  tekst_kleur        text not null default '#ffffff',
  actief             boolean not null default true,
  volgorde           integer not null default 0,
  aangemaakt         timestamptz not null default now()
);

-- ─── Verkopen ────────────────────────────────────────────────────────────────
-- Id's worden op de kassa gemaakt; schrijven gaat idempotent (upsert, ignore duplicates).

create table if not exists public.transactions (
  id                       uuid primary key default extensions.uuid_generate_v4(),
  store_id                 uuid not null references public.stores(id) on delete cascade,
  employee_id              uuid references public.employees(id) on delete set null,
  employee_naam            text,
  totaal                   numeric not null,
  btw                      numeric not null default 0,
  betaalmethode            text not null check (betaalmethode in ('contant', 'pin', 'cadeaubon', 'gesplitst')),
  betaald_cents            integer,
  wisselgeld_cents         integer,
  is_terugboeking          boolean not null default false,
  origineel_transactie_id  uuid references public.transactions(id) on delete set null,
  is_terug_geboekt         boolean not null default false,
  tijdstip                 timestamptz not null default now(),
  bestelnummer             integer,
  bestel_type              text check (bestel_type is null or bestel_type in ('afhalen', 'hier')),
  contant_cents            integer,                -- alleen bij 'gesplitst'
  pin_cents                integer                 -- alleen bij 'gesplitst'
);

create table if not exists public.transaction_lines (
  id              uuid primary key default extensions.uuid_generate_v4(),
  transaction_id  uuid not null references public.transactions(id) on delete cascade,
  naam            text not null,
  categorie       text not null default 'Overig',
  aantal          numeric not null,                -- stuks, of kg als decimaal
  prijs           numeric not null                 -- per stuk/kg, na korting; negatief bij terugboeking
);

create index if not exists transactions_store_tijdstip_idx on public.transactions (store_id, tijdstip desc);
create index if not exists transaction_lines_transaction_idx on public.transaction_lines (transaction_id);

-- ─── Beveiliging (RLS) ───────────────────────────────────────────────────────

alter table public.stores            enable row level security;
alter table public.store_settings    enable row level security;
alter table public.categories        enable row level security;
alter table public.products          enable row level security;
alter table public.discounts         enable row level security;
alter table public.employees         enable row level security;
alter table public.promotions        enable row level security;
alter table public.transactions      enable row level security;
alter table public.transaction_lines enable row level security;

drop policy if exists owner_access on public.stores;
create policy owner_access on public.stores for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists owner_access on public.store_settings;
create policy owner_access on public.store_settings for all to authenticated
  using (user_owns_store(store_id)) with check (user_owns_store(store_id));

drop policy if exists owner_access on public.categories;
create policy owner_access on public.categories for all to authenticated
  using (user_owns_store(store_id)) with check (user_owns_store(store_id));

drop policy if exists owner_access on public.products;
create policy owner_access on public.products for all to authenticated
  using (user_owns_store(store_id)) with check (user_owns_store(store_id));

drop policy if exists owner_access on public.discounts;
create policy owner_access on public.discounts for all to authenticated
  using (user_owns_store(store_id)) with check (user_owns_store(store_id));

drop policy if exists owner_access on public.employees;
create policy owner_access on public.employees for all to authenticated
  using (user_owns_store(store_id)) with check (user_owns_store(store_id));

drop policy if exists auth_promotions on public.promotions;
create policy auth_promotions on public.promotions for all to authenticated
  using (user_owns_store(store_id)) with check (user_owns_store(store_id));

drop policy if exists owner_access on public.transactions;
create policy owner_access on public.transactions for all to authenticated
  using (user_owns_store(store_id)) with check (user_owns_store(store_id));

drop policy if exists owner_access on public.transaction_lines;
create policy owner_access on public.transaction_lines for all to authenticated
  using (exists (select 1 from transactions t join stores s on s.id = t.store_id
                 where t.id = transaction_lines.transaction_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from transactions t join stores s on s.id = t.store_id
                      where t.id = transaction_lines.transaction_id and s.owner_id = auth.uid()));

-- ─── Live-updates (realtime) ─────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['categories', 'discounts', 'employees', 'products', 'promotions', 'store_settings', 'transactions'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ─── Opslag: eigen promotievideo's ───────────────────────────────────────────
-- Privé bucket; bestanden onder <store_id>/<uuid>.<ext>, max. 50 MB.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('promo-media', 'promo-media', false, 52428800, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists promo_media_lezen on storage.objects;
drop policy if exists promo_media_uploaden on storage.objects;
drop policy if exists promo_media_wijzigen on storage.objects;
drop policy if exists promo_media_verwijderen on storage.objects;

create policy promo_media_lezen on storage.objects for select to authenticated
  using (bucket_id = 'promo-media' and public.user_owns_store(((storage.foldername(name))[1])::uuid));
create policy promo_media_uploaden on storage.objects for insert to authenticated
  with check (bucket_id = 'promo-media' and public.user_owns_store(((storage.foldername(name))[1])::uuid));
create policy promo_media_wijzigen on storage.objects for update to authenticated
  using (bucket_id = 'promo-media' and public.user_owns_store(((storage.foldername(name))[1])::uuid));
create policy promo_media_verwijderen on storage.objects for delete to authenticated
  using (bucket_id = 'promo-media' and public.user_owns_store(((storage.foldername(name))[1])::uuid));
