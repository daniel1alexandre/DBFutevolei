import { DEFAULT_COURTS } from '../types/tournament.js';

const FINANCE_KEYS = ['expenses', 'sponsors', 'pixKey', 'pixKeyType', 'pixReceiverName'];
const SCHEDULE_KEYS = ['courts', 'scheduleConfig'];
const DROPPED_KEYS = ['id', 'status', 'isCompleted'];

export const PART_PERMISSIONS = {
  info: 'manageTournaments',
  finance: 'manageFinancial',
  schedule: 'manageSchedule',
};

// O painel usa um único objeto eventInfo; no banco ele é dividido em partes com permissões próprias.
export function splitEventInfo(eventInfo = {}) {
  const parts = { info: {}, finance: {}, schedule: {} };
  for (const [key, value] of Object.entries(eventInfo)) {
    if (DROPPED_KEYS.includes(key) || value === undefined) continue;
    if (FINANCE_KEYS.includes(key)) parts.finance[key] = value;
    else if (SCHEDULE_KEYS.includes(key)) parts.schedule[key] = value;
    else parts.info[key] = value;
  }
  return parts;
}

export function normalizeEventInfo(info = {}, defaultName = 'Novo Torneio de Futvôlei') {
  const eventInfo = { ...info };
  if (!eventInfo.name?.trim()) eventInfo.name = defaultName;
  if (!Array.isArray(eventInfo.courts) || eventInfo.courts.length === 0) eventInfo.courts = DEFAULT_COURTS;
  if (!Array.isArray(eventInfo.expenses)) eventInfo.expenses = [];
  if (!Array.isArray(eventInfo.sponsors)) eventInfo.sponsors = [];

  const config = eventInfo.scheduleConfig && typeof eventInfo.scheduleConfig === 'object' ? eventInfo.scheduleConfig : {};
  const days = Array.isArray(config.days) && config.days.length > 0
    ? config.days
    : [{
        id: 'day-1',
        name: 'Dia 1',
        date: eventInfo.date || '',
        startTime: config.startTime || '08:00',
        categoryIds: Array.isArray(config.categoryOrder) ? config.categoryOrder : [],
      }];
  eventInfo.scheduleConfig = {
    startTime: '08:00',
    matchDuration: 25,
    warmupDuration: 5,
    courtSwitchDuration: 3,
    selectedCourtIds: eventInfo.courts.map(c => c.id),
    categoryOrder: [],
    ...config,
    days: days.map(d => ({ ...d, categoryStartTimes: d.categoryStartTimes || {} })),
  };
  return eventInfo;
}
