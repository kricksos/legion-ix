import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isEventCompleted, isSafeEventUrl } from '../src/lib/events';

test('completed events use the calendar day in Madrid', () => {
  const now = new Date('2026-07-01T22:30:00Z');
  assert.equal(isEventCompleted('2026-07-01T12:00:00Z', now), true);
  assert.equal(isEventCompleted('2026-07-01T22:15:00Z', now), false);
  assert.equal(isEventCompleted(null, now), false);
  assert.equal(isEventCompleted('2026-12-01T23:30:00Z', new Date('2026-12-02T00:15:00Z')), false);
});

test('event URLs allow only HTTP(S) without credentials or whitespace', () => {
  assert.equal(isSafeEventUrl('https://example.com/event?x=1'), true);
  assert.equal(isSafeEventUrl('http://example.com'), true);
  for (const url of ['javascript:alert(1)', 'data:text/html,test', 'https://user:pass@example.com', 'https://example.com/a b', 'not a url']) {
    assert.equal(isSafeEventUrl(url), false, url);
  }
});
