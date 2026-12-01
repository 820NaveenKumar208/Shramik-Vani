import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { LedgerEntry } from './types';

let client: SupabaseClient | undefined;
let workerId: string | undefined;
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export function isCloudConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

function getClient(): SupabaseClient | undefined {
  if (!isCloudConfigured()) return undefined;
  client ??= createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}

async function getWorkerId(supabase: SupabaseClient): Promise<string> {
  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData.session?.user.id) return sessionData.session.user.id;
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user?.id) throw error ?? new Error('Cloud login abhi uplabdh nahi hai.');
  return data.user.id;
}

export async function syncPending(entries: LedgerEntry[]): Promise<LedgerEntry[]> {
  const supabase = getClient();
  if (!supabase || entries.length === 0) return [];
  workerId ??= await getWorkerId(supabase);
  const rows = entries.map((entry) => ({
    id: entry.id,
    worker_id: workerId,
    kind: entry.kind,
    day_key: entry.dayKey,
    created_at: entry.createdAt,
    entry_data: entry,
  }));
  const { error } = await supabase.from('ledger_entries').upsert(rows, { onConflict: 'id' });
  if (error) throw error;
  const syncedAt = new Date().toISOString();
  return entries.map((entry) => ({ ...entry, syncedAt }));
}

export type SyncState = 'offline' | 'local' | 'syncing' | 'synced' | 'error';
