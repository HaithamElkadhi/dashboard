/** `done` and `note` are also read by the student portal. `place` (text) is created by scripts/setup-admission-fields.mjs. */
export const DEPOSIT_FIELDS = { done: 'fldVsPZX5T0OO0VhS', note: 'fld0t9hHbtgI873j6', place: '' };
/** Where the file was handed in: one place, or both. */
export const DEPOSIT_PLACES = ['Bureau', 'En ligne'];
const placeValues = ['', ...DEPOSIT_PLACES, DEPOSIT_PLACES.join(' + ')];
export const depositPlaces = place => DEPOSIT_PLACES.filter(item => place.split(' + ').includes(item));

export function readPreparationDeposit(fields = {}, ids = DEPOSIT_FIELDS) {
  return { done: fields[ids.done] === true, note: fields[ids.note] || '', place: placeValues.includes(fields[ids.place]) ? fields[ids.place] : '' };
}
/** Ticking a place means the file was handed in; "Non fait" clears the places. */
export function togglePlace(form, place) {
  const next = DEPOSIT_PLACES.filter(item => depositPlaces(form.place).includes(item) !== (item === place)).join(' + ');
  return { ...form, place: next, done: next ? true : form.done };
}
export function validatePreparationDeposit(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['done', 'note', 'place'].includes(key)) ||
      typeof input.done !== 'boolean' || typeof input.note !== 'string' || input.note.length > 2000 ||
      !placeValues.includes(input.place) || input.place && !input.done) {
    throw new Error('Choisissez un statut, un lieu de dépôt et une note de 2 000 caractères maximum.');
  }
  return { done: input.done, note: input.note.trim(), place: input.place };
}
