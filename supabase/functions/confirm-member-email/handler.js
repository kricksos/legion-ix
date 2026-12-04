const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createConfirmMemberEmailHandler({ createClient, url, anonKey, serviceRoleKey, logger = console }) {
  const json = (status, body) => new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    if (!url || !anonKey || !serviceRoleKey) {
      logger.error('Manual email confirmation is not configured.');
      return json(500, { error: 'configuration_error' });
    }

    const authorization = request.headers.get('Authorization') ?? '';
    const match = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!match) return json(401, { error: 'authentication_required' });

    const client = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${match[1]}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: session, error: sessionError } = await client.auth.getUser(match[1]);
    if (sessionError || !session.user) {
      if (sessionError && sessionError.status >= 500) {
        logger.error('Unable to verify administrator session.', sessionError.status);
        return json(502, { error: 'authentication_unavailable' });
      }
      return json(401, { error: 'authentication_required' });
    }

    const { data: isAdmin, error: roleError } = await client.rpc('is_admin');
    if (roleError) {
      logger.error('Unable to verify administrator role.', roleError.code);
      return json(502, { error: 'role_check_failed' });
    }
    if (isAdmin !== true) return json(403, { error: 'admin_required' });

    let body;
    try {
      body = await request.json();
    } catch {
      return json(400, { error: 'invalid_request' });
    }
    if (!body || typeof body !== 'object' || typeof body.user_id !== 'string' || !uuidPattern.test(body.user_id)) {
      return json(400, { error: 'invalid_user_id' });
    }

    const adminClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await adminClient.auth.admin.updateUserById(body.user_id, { email_confirm: true });
    if (error || !data.user?.email_confirmed_at) {
      logger.error('Unable to confirm member email.', error?.status ?? 'Confirmation missing from Auth response.');
      return json(502, { error: 'confirmation_failed' });
    }
    return json(200, { confirmed: true });
  };
}
