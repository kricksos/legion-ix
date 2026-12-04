import { createClient } from 'npm:@supabase/supabase-js@2.117.2';
import { createConfirmMemberEmailHandler } from './handler.js';

const handler = createConfirmMemberEmailHandler({
  createClient,
  url: Deno.env.get('SUPABASE_URL'),
  anonKey: Deno.env.get('SUPABASE_ANON_KEY'),
  serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
});

Deno.serve(handler);
