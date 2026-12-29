// Personal form of a student (forms.jeexpert.com, "form-jeexpert" project): it opens with what the
// file already says and saves the answers in the same Students record.
export const STUDENT_FORM_URL = 'https://forms.jeexpert.com/orientation-italy';
export const studentFormLink = recordId => `${STUDENT_FORM_URL}/${recordId}`;

export const STUDENT_FORM_SUBJECT = 'Votre orientation en Italie : complétez votre profil';
export function studentFormMessage(studentName, link) {
  // A phone number stands for the name when it is not known yet.
  const firstName = /\p{L}/u.test(studentName || '') ? String(studentName).trim().split(/\s+/)[0] : '';
  return `Bonjour${firstName ? ` ${firstName}` : ''},

Pour préparer votre orientation en Italie, merci de compléter votre profil ici :
${link}

Vos informations déjà connues sont préremplies. Cela prend environ 5 minutes. Ce lien est personnel : ne le partagez pas.

Dès réception, nous préparons votre rapport d’orientation.

L’équipe JEEXPERT
WhatsApp : +216 50 511 915`;
}
