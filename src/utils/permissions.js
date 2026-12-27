// Regras de acesso usadas pelo servidor (que decide) e pelo painel (que só esconde botões).
export const PERMISSION_KEYS = [
  'manageTournaments', 'manageCategories', 'manageTeams',
  'manageFinancial', 'manageMatches', 'drawBracket', 'manageUsers',
];

export const USER_ROLES = {
  ADMIN: { name: 'Administrador', description: 'Acesso total', badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  OPERATOR: { name: 'Mesário / Operador', description: 'Conforme as permissões marcadas', badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
  VIEWER: { name: 'Visualizador', description: 'Somente leitura', badgeColor: 'bg-slate-500/20 text-slate-300 border-slate-500/40' },
};

export function can(user, permission) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role !== 'OPERATOR') return false;
  const p = user.permissions || {};
  if (permission === 'manageCategories') return Boolean(p.manageCategories || p.manageTournaments);
  if (permission === 'manageSchedule') return Boolean(p.drawBracket || p.manageTournaments);
  return Boolean(p[permission]);
}
