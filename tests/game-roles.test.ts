import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGameRoles } from '../src/lib/gameRoles';

test('accepts multiple roles and an empty selection for existing accounts', () => {
  assert.deepEqual(parseGameRoles(['rifleman', 'medic', 'team_leader']), ['rifleman', 'medic', 'team_leader']);
  assert.deepEqual(parseGameRoles([]), []);
});

test('rejects permissions, unknown roles and malformed profile data', () => {
  for (const value of [['admin'], ['rifleman', null], ['unknown'], 'medic', null, Array(8).fill('medic')]) {
    assert.throws(() => parseGameRoles(value), /roles de juego no son válidos/);
  }
});
