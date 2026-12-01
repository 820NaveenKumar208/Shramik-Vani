-- Run this in the Supabase SQL editor. Enable Anonymous Sign-Ins in Auth settings for this prototype.
create table if not exists public.ledger_entries (
  id uuid primary key,
  worker_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('work', 'advance')),
  day_key text not null,
  created_at timestamptz not null,
  entry_data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists ledger_entries_worker_day_idx
  on public.ledger_entries (worker_id, day_key desc);

alter table public.ledger_entries enable row level security;

create policy "Workers can read their own entries"
  on public.ledger_entries for select
  to authenticated
  using (auth.uid() = worker_id);

create policy "Workers can insert their own entries"
  on public.ledger_entries for insert
  to authenticated
  with check (auth.uid() = worker_id);

create policy "Workers can update their own entries"
  on public.ledger_entries for update
  to authenticated
  using (auth.uid() = worker_id)
  with check (auth.uid() = worker_id);
