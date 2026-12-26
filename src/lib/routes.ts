export type Route =
  | { name: 'dashboard' }
  | { name: 'add'; editId?: string }
  | { name: 'registry' }
  | { name: 'sessions' }
  | { name: 'vault' }
  | { name: 'security' };
