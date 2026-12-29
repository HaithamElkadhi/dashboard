// The CRM lead window: the lead itself, then the student file that Orientation reads.
import { emptyProposalData } from './proposalItaly/initialData.js';
import { ageFromBirthday, emptyOrientationData } from './orientationItaly/orientationMapping.js';
import { leadToStudent } from './facebookAds.js';

const text = value => String(value ?? '').trim();
export const leadName = lead => [lead.firstName, lead.lastName].map(text).filter(Boolean).join(' ');
/** False for a phone number standing for a name that is not known yet. */
export const hasLetters = value => /\p{L}/u.test(text(value));

/** What the edit form of a lead starts from. */
export const leadForm = lead => ({
  source: lead.source, phone: lead.phone, lastName: lead.lastName || '', firstName: lead.firstName || '', email: lead.email || '', age: lead.age ?? '', city: lead.city || '',
  diplomas: lead.diplomas || [], studyFields: lead.studyFields || [], note: lead.note || '', status: lead.status || '',
});

/** What is still empty on the lead, in the order of the form. */
export function leadMissing(form) {
  return [['Nom', form.lastName], ['Prénom', form.firstName], ['Email', form.email], ['Âge', form.age], ['Ville', form.city],
    ['Diplôme', form.diplomas?.length], ['Domaine d’étude', form.studyFields?.length], ['Statut', form.status]]
    .filter(([, value]) => !text(value || '')).map(([label]) => label);
}

/** The student file a lead starts with, before it has a Students record. */
export function fileFromLead(lead) {
  const base = emptyProposalData(), student = leadToStudent(lead);
  return {
    ...base, studentName: leadName(lead), email: student.email, phone: student.phone,
    studentProfile: { ...base.studentProfile, ...student.profile },
    studyPreferences: { ...base.studyPreferences, ...student.preferences },
    orientation: {
      ...emptyOrientationData(), declaredAge: student.declaredAge == null ? '' : String(student.declaredAge),
      diplomas: student.profile.obtainedDiploma.map(diploma => ({ diploma, name: '', institute: '', start: '', graduation: '', score: '', maxScore: '20', desc: '' })),
    },
    orientationReports: [],
  };
}

/** The student file with what was changed on the lead (`before` → `form`), or what the file did not have yet. */
export function withLeadChanges(file, before, form) {
  const pick = (current, was, now) => (text(now) && (text(was) !== text(now) || !text(current)) ? text(now) : current);
  const age = file.orientation.birthday ? file.orientation.declaredAge : pick(file.orientation.declaredAge, before.age, form.age);
  return {
    ...file,
    studentName: pick(file.studentName, leadName(before), leadName(form)),
    email: pick(file.email, before.email, form.email),
    phone: pick(file.phone, before.phone, form.phone),
    orientation: { ...file.orientation, declaredAge: age },
  };
}

/** Age of the lead: typed, else worked out from the birthday of the student file. */
export const ageWithFile = (form, file) => (text(form.age) ? form.age : ageFromBirthday(file?.orientation?.birthday || '') || '');
