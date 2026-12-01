export const PRE_CANDIDATURE_TABLE = 'tblIMdIC7CjvhK5Sw';
export const COURSE_LINK_FIELD = 'fldf6geRdPQmu3zoT';

export function courseLink(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export const PRE_CANDIDATURE_COLUMNS = [
  { id: 'flduEvJ2GJeEs85TP', label: 'Université' },
  { id: 'fldSdohn2HEytpvr5', label: 'Master en anglais' },
  { id: 'fld2jSn73nNebHgf6', label: 'Adéquation et prérequis' },
  { id: 'fldiqYpHqUZLYClp6', label: 'Frais' },
  { id: 'fld6KiXJEfkVTcJA4', label: 'Date limite' },
  { id: 'fldWzwhircAjdOSI3', label: 'Ouverture' },
  { id: 'fldmfUV9JMb6oire3', label: 'Procédure et source' },
  { id: 'flde5OJeIpTIukPwb', label: 'Score /10' },
  { id: 'fld0VR2uxtMIYicRn', label: 'Statut' },
  { id: COURSE_LINK_FIELD, label: 'Lien de la formation' },
];
