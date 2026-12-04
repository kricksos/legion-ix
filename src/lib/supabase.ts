import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase = isSupabaseConfigured && supabaseUrl && supabasePublishableKey
  ? createClient(supabaseUrl, supabasePublishableKey)
  : null;

let pendingPasswordRecovery = false;

supabase?.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') pendingPasswordRecovery = true;
  if (event === 'SIGNED_OUT') pendingPasswordRecovery = false;
});

export function hasPendingPasswordRecovery() {
  return pendingPasswordRecovery;
}

export function clearPendingPasswordRecovery() {
  pendingPasswordRecovery = false;
}