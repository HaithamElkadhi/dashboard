import { ADMISSION_REQUIREMENTS_FIELD } from './admissionRequirements.js';
import { readPreparationDeposit } from './preparationDeposit.js';

/** Prospects field with the status chosen by hand; empty = automatic. Created by scripts/setup-admission-fields.mjs. */
export const FOLDER_STATUS_FIELD = '';
export const FOLDER_STATUS_COLORS = { Complete: 'bg-emerald-500', 'Missing documents': 'bg-amber-500', 'No folder': 'bg-red-500' };
export const FOLDER_STATUSES = Object.keys(FOLDER_STATUS_COLORS);

/** The status shown, the one worked out from the file, and the one chosen by hand ('' when automatic). */
export function readFolderStatus(fields = {}, field = FOLDER_STATUS_FIELD) {
  const automatic = readPreparationDeposit(fields).done ? 'Complete' : fields[ADMISSION_REQUIREMENTS_FIELD] ? 'Missing documents' : 'No folder';
  const forced = FOLDER_STATUSES.includes(fields[field]) ? fields[field] : '';
  return { status: forced || automatic, automatic, forced };
}
export function validateFolderStatus(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => key !== 'forced') || !['', ...FOLDER_STATUSES].includes(input.forced)) {
    throw new Error('Choisissez un statut de dossier valide.');
  }
  return { forced: input.forced };
}
