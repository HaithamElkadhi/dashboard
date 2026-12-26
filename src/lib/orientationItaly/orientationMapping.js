// JEEXPERT Orientation Italy — dashboard data model, Airtable mapping and engine adapter.
// Lives next to orientationEngine.js in src/lib/orientationItaly/.

// New Prospects fields created for this page (base appkqvTuc8F0AhWPp, table tblQPh56AAmCe1bTj).
// Add these to PF in src/lib/config.js.
export const OF = {
  diplomasJson: 'fldbUmsrW65PSwLHe', // multilineText — "Orientation — Diplomas" (JSON array)
  experienceJson: 'fldFTSU7aaqpa4DEj', // multilineText — "Orientation — Experience" (JSON array)
  studyGoal: 'fld7GspFmw2Wy32So', // multilineText — "Orientation — Study Goal"
  openToCareerChange: 'fldFIWhPFb9TmP4ou', // singleSelect Yes | Maybe | No
  otherInterests: 'fldVSsDx2Q8SkQnLn', // singleLineText
  declaredAge: 'fldOrryVejdyYQaMA', // number (0 decimals)
  reportLanguage: 'fldo7IlkrWT4ibV17', // singleSelect English | French
  promptDate: 'fldQvDrtX6h8aL0dL', // date (ISO) — last prompt generated
  report: 'fldJPLlVKsHR34D3U', // multipleAttachments — PDF uploaded back
};

export const STATUS_TO_ENGINE = { Student: 'study', Employed: 'work', Freelancer: 'freelance', Unemployed: 'jobseek' };
export const CAREER_CHANGE_TO_ENGINE = { Yes: 'yes', Maybe: 'maybe', No: 'no' };
export const SCALE_OPTIONS = ['20', '4', '5', '10', '100', '110', '30'];
const CITY_LABELS = {
  large_international: 'Large international city (Milan, Rome, Turin)',
  student_city: 'Student city (Bologna, Padua, Pisa)',
  affordable_south: 'Affordable southern region (Naples, Palermo, Bari)',
  no_preference: 'No preference',
};

/** Orientation-only part of the page state (the rest reuses emptyProposalData()). */
export function emptyOrientationData() {
  return {
    birthday: '', // PF.birthday (YYYY-MM-DD)
    declaredAge: '', // OF.declaredAge
    countryOfResidence: '', // PF.countryOfResidence (singleSelect, country names)
    // One row per obtained diploma (same pills as the Proposal):
    // { diploma, name, institute, start, graduation: '' | 'ongoing' | 'YYYY', score, maxScore: '20' | '4' | ..., desc }
    diplomas: [],
    // { role, org, from, to, desc } — to '' = ongoing
    experiences: [],
    studyGoal: '',
    openToCareerChange: '', // 'Yes' | 'Maybe' | 'No'
    otherInterests: '',
    reportLanguage: 'English', // 'English' | 'French'
  };
}

export function ageFromBirthday(birthday, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthday || '');
  if (!m) return '';
  let a = now.getFullYear() - +m[1];
  if (now.getMonth() + 1 < +m[2] || (now.getMonth() + 1 === +m[2] && now.getDate() < +m[3])) a -= 1;
  return a > 0 && a < 100 ? String(a) : '';
}

/** "2027/2028" -> "2027"; Flexible or empty -> the next intake not yet started. */
export function intakeYear(intended, now = new Date()) {
  const m = /^(\d{4})\//.exec(intended || '');
  if (m) return m[1];
  return String(now.getMonth() >= 8 ? now.getFullYear() + 1 : now.getFullYear());
}

export function teachingLanguage(programLanguages = []) {
  const en = programLanguages.includes('EN'), it = programLanguages.includes('IT');
  return en && !it ? 'en' : it && !en ? 'it' : 'any';
}

/**
 * Page state -> OrientationProfile for the engine (and the JEEXPERT_PROFILE line).
 * data = { ...emptyProposalData() fields, orientation: emptyOrientationData() }
 */
export function toOrientationProfile(data, now = new Date()) {
  const sp = data.studentProfile || {}, pr = data.studyPreferences || {}, o = data.orientation || emptyOrientationData();
  const city = [CITY_LABELS[pr.cityPreferenceType] || '', (pr.preferredCityUniversity || '').trim()].filter(Boolean).join(' · ');
  return {
    form: {
      name: (data.studentName || '').trim(),
      age: ageFromBirthday(o.birthday, now) || (o.declaredAge !== '' && o.declaredAge != null ? String(o.declaredAge) : ''),
      nat: data.nationality || '',
      res: o.countryOfResidence || '',
      intake: intakeYear(pr.intendedIntake, now),
      status: STATUS_TO_ENGINE[sp.currentStatus] || '',
      acLevel: sp.academicLevel || '',
      level: pr.targetDegreeLevel || '',
      tlang: teachingLanguage(pr.programLanguages || []),
      primField: pr.fieldOfStudyPrimary || '',
      altField: pr.alternativeField || '',
      fieldDesc: o.studyGoal || '',
      rlang: o.reportLanguage === 'French' ? 'fr' : 'en',
    },
    diplomas: (o.diplomas || []).map((d) => ({
      type: d.diploma || '',
      name: d.name || '',
      inst: d.institute || '',
      start: d.start === '' || d.start == null ? '' : Number(d.start),
      end: d.graduation && d.graduation !== 'ongoing' ? Number(d.graduation) : '',
      ongoing: d.graduation === 'ongoing',
      gpa: d.score === '' || d.score == null ? '' : Number(d.score),
      scale: String(d.maxScore || '20'),
      desc: d.desc || '',
    })),
    experiences: (o.experiences || []).filter((x) => x.role || x.org).map((x) => ({
      role: x.role || '', org: x.org || '',
      from: x.from === '' || x.from == null ? '' : Number(x.from),
      to: x.to === '' || x.to == null ? '' : Number(x.to),
      desc: x.desc || '',
    })),
    languages: (sp.languageRecords || []).map((r) => ({ language: r.language, level: r.level || '', cert: r.certificate || '' })),
    interests: o.otherInterests || '',
    openToCareerChange: CAREER_CHANGE_TO_ENGINE[o.openToCareerChange] || '',
    preferredCities: city,
    notes: (sp.note || '').trim(),
    airtable: '',
  };
}

/** Text written to "Academic Record — Description" (same format the Proposal parses back). */
export function academicLines(diplomas = []) {
  return diplomas.filter((d) => d.diploma).map((d) => {
    const score = d.score !== '' && d.score != null ? `${d.score}/${d.maxScore || 20}` : '—';
    const gpa = d.score !== '' && d.score != null && d.maxScore ? ` (GPA: ${((Number(d.score) / Number(d.maxScore)) * 4).toFixed(2)})` : '';
    const years = d.graduation === 'ongoing' ? `${d.start ? d.start + '–' : ''}ongoing` : [d.start, d.graduation].filter(Boolean).join('–');
    const details = [d.name, d.institute, years].filter(Boolean).join(' · ');
    return `${d.diploma}: ${score}${gpa}${details ? ` | ${details}` : ''}`;
  }).join('\n');
}

/** Airtable fields written by "Save to Airtable" on the Orientation page (only the orientation part). */
export function orientationAirtableFields(data, PF) {
  const o = data.orientation;
  const f = {};
  f[OF.diplomasJson] = JSON.stringify(o.diplomas || []);
  f[OF.experienceJson] = JSON.stringify((o.experiences || []).filter((x) => x.role || x.org));
  f[OF.studyGoal] = o.studyGoal || '';
  f[OF.openToCareerChange] = o.openToCareerChange || null;
  f[OF.otherInterests] = o.otherInterests || '';
  f[OF.declaredAge] = o.declaredAge === '' || o.declaredAge == null ? null : Number(o.declaredAge);
  f[OF.reportLanguage] = o.reportLanguage || 'English';
  f[PF.birthday] = o.birthday || null;
  f[PF.countryOfResidence] = o.countryOfResidence || null;
  // Keep the Proposal fields in step so the Proposal page shows the same data
  f[PF.obtainedDiplomas] = [...new Set((o.diplomas || []).map((d) => d.diploma).filter(Boolean))];
  const lines = academicLines(o.diplomas);
  if (lines) f[PF.academicRecordDescription] = lines;
  return f;
}

const parseJson = (v, fallback) => { try { const x = JSON.parse(v); return Array.isArray(x) ? x : fallback; } catch { return fallback; } };

/**
 * Airtable record -> orientation part of the state. `proposal` is the result of
 * normalizeProposalRecord(record) (already used by the Proposal page).
 */
export function orientationFromRecord(record, proposal, PF) {
  const f = record.fields || {};
  const base = emptyOrientationData();
  let diplomas = parseJson(f[OF.diplomasJson], null);
  if (!diplomas) {
    // Migration: build the rows from the Proposal academic records (diploma + score/max)
    diplomas = (proposal.studentProfile.academicRecords || []).map((r) => ({
      diploma: r.diploma, name: '', institute: '', start: '', graduation: '', score: r.score || '',
      maxScore: SCALE_OPTIONS.includes(String(r.maxScore)) ? String(r.maxScore) : '20', desc: '',
    }));
  }
  // A diploma ticked in "Obtained Diplomas" but missing from the JSON gets an empty row
  (proposal.studentProfile.obtainedDiploma || []).forEach((t) => {
    if (!diplomas.some((d) => d.diploma === t)) diplomas.push({ diploma: t, name: '', institute: '', start: '', graduation: '', score: '', maxScore: '20', desc: '' });
  });
  return {
    ...base,
    birthday: f[PF.birthday] || '',
    declaredAge: f[OF.declaredAge] != null ? String(f[OF.declaredAge]) : '',
    countryOfResidence: f[PF.countryOfResidence] || '',
    diplomas,
    experiences: parseJson(f[OF.experienceJson], []),
    studyGoal: f[OF.studyGoal] || '',
    openToCareerChange: f[OF.openToCareerChange] || '',
    otherInterests: f[OF.otherInterests] || '',
    reportLanguage: f[OF.reportLanguage] || 'English',
  };
}

/** Fields the colleague must fill before "Generate prompt" is enabled. */
export function missingForPrompt(data) {
  const p = toOrientationProfile(data);
  const miss = [];
  if (!p.form.name) miss.push('Full name');
  if (!p.form.age) miss.push('Birthday or declared age');
  if (!p.form.nat) miss.push('Nationality');
  if (!p.form.status) miss.push('Current status');
  if (!p.form.acLevel) miss.push('Academic level');
  if (!p.form.level) miss.push('Degree level');
  if (!p.form.primField) miss.push('Primary field');
  if (!p.diplomas.length) miss.push('At least one diploma');
  if (!p.languages.length) miss.push('Language profile');
  return miss;
}

/** Completion of a student file: the 9 prompt requirements + a diploma score, in %. */
export function orientationCompletion(data) {
  const missing = missingForPrompt(data);
  const hasScore = (data.orientation?.diplomas || []).some((d) => d.score !== '' && d.score != null);
  return { missing, hasScore, pct: Math.round(((9 - missing.length) + (hasScore ? 1 : 0)) / 10 * 100) };
}
