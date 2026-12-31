/** `done` is also read by the student portal. `progress` (text) is created by scripts/setup-admission-fields.mjs. */
export const TRANSLATION_FIELDS = { done: 'fldc3wGaASfUESuQP', progress: '' };
export const TRANSLATION_PROGRESS = ['Documents reçus', 'Traduction en cours'];
export const TRANSLATION_STATUSES = ['Non fait', ...TRANSLATION_PROGRESS, 'Fait'];

export function readPreparationTranslation(fields = {}, ids = TRANSLATION_FIELDS) {
  return { done: fields[ids.done] === true, progress: TRANSLATION_PROGRESS.includes(fields[ids.progress]) ? fields[ids.progress] : '' };
}
export const translationStatus = ({ done, progress }) => done ? 'Fait' : progress || 'Non fait';
export const translationInput = status => ({ done: status === 'Fait', progress: TRANSLATION_PROGRESS.includes(status) ? status : '' });
export function validatePreparationTranslation(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['done', 'progress'].includes(key)) ||
      typeof input.done !== 'boolean' || !['', ...TRANSLATION_PROGRESS].includes(input.progress) || input.done && input.progress) {
    throw new Error('Choisissez un statut de traduction valide.');
  }
  return { done: input.done, progress: input.progress };
}
