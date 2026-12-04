const assert = require('node:assert/strict');
const { test } = require('node:test');

const userId = '00000000-0000-0000-0000-000000000001';

async function setup({ user = { id: 'admin' }, sessionError = null, isAdmin = true, roleError = null, updateError = null, confirmed = true } = {}) {
  const { createConfirmMemberEmailHandler } = await import('../supabase/functions/confirm-member-email/handler.js');
  const calls = [];
  const createClient = (_url, key, options) => {
    calls.push({ key, options });
    if (key === 'anon') {
      return {
        auth: { getUser: async (token) => { calls.push({ token }); return { data: { user }, error: sessionError }; } },
        rpc: async (name) => { calls.push({ rpc: name }); return { data: isAdmin, error: roleError }; },
      };
    }
    return {
      auth: { admin: { updateUserById: async (id, attributes) => {
        calls.push({ id, attributes });
        return { data: { user: confirmed ? { email_confirmed_at: '2026-01-01' } : {} }, error: updateError };
      } } },
    };
  };
  const handler = createConfirmMemberEmailHandler({
    createClient, url: 'https://example.test', anonKey: 'anon', serviceRoleKey: 'service',
    logger: { error() {} },
  });
  const request = (body = { user_id: userId }, authorization = 'Bearer test-token') => new Request('https://example.test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
    body: JSON.stringify(body),
  });
  return { handler, request, calls };
}

test('only an authenticated administrator can confirm the requested account', async () => {
  const { handler, request, calls } = await setup();
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { confirmed: true });
  assert.equal(calls[0].key, 'anon');
  assert.equal(calls[0].options.global.headers.Authorization, 'Bearer test-token');
  assert.deepEqual(calls[1], { token: 'test-token' });
  assert.deepEqual(calls[2], { rpc: 'is_admin' });
  assert.equal(calls[3].key, 'service');
  assert.deepEqual(calls[4], { id: userId, attributes: { email_confirm: true } });
});

test('rejects missing or invalid sessions and non-admin users before using privileged credentials', async () => {
  for (const [options, authorization, expected] of [
    [{}, '', 401],
    [{ user: null, sessionError: { status: 401 } }, 'Bearer invalid', 401],
    [{ isAdmin: false }, 'Bearer member', 403],
    [{ roleError: { message: 'unavailable' } }, 'Bearer admin', 502],
  ]) {
    const { handler, request, calls } = await setup(options);
    assert.equal((await handler(request({ user_id: userId }, authorization))).status, expected);
    assert.equal(calls.some((call) => call.key === 'service'), false);
  }
});

test('rejects malformed target IDs without modifying an account', async () => {
  const { handler, request, calls } = await setup();
  assert.equal((await handler(request({ user_id: 'not-a-uuid' }))).status, 400);
  assert.equal(calls.some((call) => call.key === 'service'), false);
});

test('reports Auth failures or an unconfirmed response rather than reporting success', async () => {
  for (const options of [{ updateError: { message: 'unavailable' } }, { confirmed: false }]) {
    const { handler, request } = await setup(options);
    const response = await handler(request());
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'confirmation_failed' });
  }
});

test('supports browser preflight without invoking Auth', async () => {
  const { handler, calls } = await setup();
  const response = await handler(new Request('https://example.test', { method: 'OPTIONS' }));
  assert.equal(response.status, 204);
  assert.match(response.headers.get('access-control-allow-headers'), /authorization/);
  assert.deepEqual(calls, []);
});
