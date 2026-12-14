import { createClient } from '@supabase/supabase-js';

import { sessionKey, remaining, forget } from './session';

export const BUCKET = 'minicloud';

export function createStorageClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !url.startsWith('https://')) return null;
  try {
    if (typeof window !== 'undefined' && !(remaining() > 0)) forget();
    return createClient(url, key, {
      auth: {
        persistSession: true,
        storageKey: sessionKey,
        detectSessionInUrl: false,
      },
    });
  } catch {
    return null;
  }
}
