// Team-wide To do lists: every task filed in one is visible to the whole team.
import { STANDUP_LIST } from './standup.js';

export { STANDUP_LIST };
export const RAPPEL_LIST = 'rappel/shared';
export const TEAM_LISTS = Object.freeze([
  { id: STANDUP_LIST, name: 'Standup', color: '#2F5BEA', shared: true },
  { id: RAPPEL_LIST, name: 'Rappel', color: '#D99A00', shared: true },
]);
export const isTeamList = id => TEAM_LISTS.some(list => list.id === id);
