import { createClient } from '@supabase/supabase-js';

export const BUCKET = 'minicloud';

export function createStorageClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !url.startsWith('https://')) return null;
  try {
    return createClient(url, key, {
      auth: { persistSession: false, detectSessionInUrl: false },
    });
  } catch {
    return null;
  }
}
