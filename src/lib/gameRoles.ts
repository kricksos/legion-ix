export const gameRoleOptions = [
  { value: 'rifleman', label: 'Fusilero' },
  { value: 'dmr', label: 'DMR' },
  { value: 'sniper', label: 'Francotirador' },
  { value: 'support', label: 'Apoyo' },
  { value: 'medic', label: 'Sanitario' },
  { value: 'radio_operator', label: 'Operador de radio' },
  { value: 'team_leader', label: 'TL (Team Leader)' },
] as const;

export type GameRole = typeof gameRoleOptions[number]['value'];

export function isGameRole(value: unknown): value is GameRole {
  return gameRoleOptions.some(option => option.value === value);
}

export function parseGameRoles(value: unknown): GameRole[] {
  if (!Array.isArray(value) || value.length > gameRoleOptions.length || !value.every(isGameRole)) {
    throw new Error('Los roles de juego no son válidos.');
  }
  return value;
}
