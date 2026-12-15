import type { User } from './services/api';

type UserRole = Pick<User, 'role' | 'practice_type' | 'firm_id'>;

const clientAndLawyerWorkspaces = new Set([
  'contacts',
  'messages',
  'cases',
  'documents',
  'calendar',
  'invoices'
]);

export function canAccessWorkspace(user: UserRole | null | undefined, workspace: string): boolean {
  if (!user) return false;

  if (workspace === 'dashboard') return true;
  if (user.role === 'admin') return true;
  if (workspace === 'complaints') {
    return user.role === 'customer' || user.role === 'lawyer';
  }
  if (workspace === 'verifications') return false;
  if (workspace === 'firm') {
    return user.role === 'lawyer' && user.practice_type === 'firm' && Boolean(user.firm_id);
  }
  if (workspace === 'tasks' || workspace === 'research') return user.role === 'lawyer';
  if (clientAndLawyerWorkspaces.has(workspace)) {
    return user.role === 'customer' || user.role === 'lawyer';
  }
  return false;
}
