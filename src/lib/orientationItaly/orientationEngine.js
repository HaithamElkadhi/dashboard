// JEEXPERT Orientation Italy — pure engine (no DOM, no React): the score out of 100 and its alerts.
//
// Input: an OrientationProfile:
// {
//   form: { name, age, nat, res, intake, status, acLevel, level, tlang, primField, altField, fieldDesc, rlang },
//   diplomas: [{ type, name, inst, start, end, ongoing, gpa, scale, desc }],
//   experiences: [{ role, org, from, to, desc }],
//   languages: [{ language, level, cert }],
//   interests, openToCareerChange, preferredCities, notes, airtable
// }

export const LV = ['None', 'A2', 'B1', 'B2', 'C1', 'C2'];
const CERTL = {
  has: ['official certificate', 'certificat officiel'],
  preparing: ['certificate in preparation', 'certificat en préparation'],
  ef: ['EF SET test', 'test EF SET'],
  none: ['no certificate', 'pas de certificat'],
};
const certTxt = (c, L) => (CERTL[c] ? CERTL[c][L === 'fr' ? 1 : 0] : '');
export const DIP_TYPES = ['Bac', 'BTS', 'BTP', 'Licence', 'Master', 'Engineering Degree', 'PhD'];
const DIP_LONG = { Bac: 'Baccalauréat', 'Engineering Degree': 'Engineering degree' };
export const SCALES = ['20', '4', '5', '10', '100', '110', '30'];
export const LP_LANGS = ['English', 'French', 'Italian', 'Spanish', 'German', 'Arabic', 'Other'];
export const LP_LEVELS = ['Aucun', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'Native'];
export const LP_CERTS = ['IELTS', 'TOEFL', 'TOEIC', 'Cambridge', 'Duolingo', 'DELF', 'DALF', 'None'];
const LP_N = { Aucun: '0', A1: '1', A2: '1', B1: '2', B2: '3', C1: '4', C2: '5', Native: '5' };
const ANCH = { 20: [10, 16], 4: [2, 3.7], 5: [2, 4.5], 10: [6, 9], 100: [50, 85], 110: [66, 105], 30: [18, 28] };
const T = (en, fr) => ({ en, fr });
const yr = (v) => {
  const n = parseInt(v, 10);
  return n > 1900 && n < 2100 ? n : null;
};
const s = (v) => String(v ?? '').trim();
export const dipTitle = (d) => [d.type ? DIP_LONG[d.type] || d.type : '', d.name].filter(Boolean).join(', ') || d.title || '';

/** Diplomas from the oldest to the latest. One without a year comes just after the lower diplomas. */
export function chronological(dips) {
  const rank = (x) => DIP_TYPES.indexOf(x.type), known = (x) => (x.ongoing ? 9999 : yr(x.end));
  const year = (x) => known(x) ?? Math.max(0, ...dips.filter((o) => !o.ongoing && rank(o) < rank(x)).map((o) => known(o) || 0));
  return [...dips].sort((a, b) => year(a) - year(b) || rank(a) - rank(b));
}

/** Normalises a profile: sorted diplomas and languages, texts trimmed. */
export function normalizeProfile(p = {}, now = new Date()) {
  const f = p.form || {};
  const d = {
    name: s(f.name), age: s(f.age), nat: s(f.nat), res: s(f.res), intake: s(f.intake ?? '2027') || '',
    status: s(f.status), acLevel: s(f.acLevel), level: s(f.level), tlang: s(f.tlang),
    eng: '', ita: '', cert: '', primField: s(f.primField), altField: s(f.altField), fieldDesc: s(f.fieldDesc),
    rlang: s(f.rlang ?? 'en') || '',
  };
  if (f.intake === undefined) d.intake = '2027';
  if (f.rlang === undefined) d.rlang = 'en';
  if (!d.level) d.level = 'bachelor';

  const ord = (t) => { const k = DIP_TYPES.indexOf(t); return k < 0 ? 99 : k; };
  const dips = (p.diplomas || []).map((x) => {
    const o = {
      type: x.type || '', name: x.name || '', inst: x.inst || x.institute || '', start: x.start ?? '',
      end: x.end ?? '', ongoing: !!x.ongoing, gpa: x.gpa ?? '', scale: String(x.scale || '20'), desc: x.desc || '',
    };
    o.title = dipTitle(o);
    return o;
  }).sort((a, b) => ord(a.type) - ord(b.type));
  const exps = (p.experiences || []).map((x) => ({ ...x }));

  // Language profile -> eng / ita / cert used by the score
  const seen = [...new Set((p.languages || []).map((l) => l.language))];
  const langs = seen.filter((l) => LP_LANGS.includes(l)).sort((a, b) => LP_LANGS.indexOf(a) - LP_LANGS.indexOf(b));
  const recIn = {};
  (p.languages || []).forEach((l) => { recIn[l.language] = { level: l.level || '', cert: l.cert || l.certificate || '' }; });
  const lrec = {};
  langs.forEach((l) => { lrec[l] = { level: recIn[l]?.level || '', cert: recIn[l]?.cert || '' }; });
  if (langs.length) {
    d.eng = langs.includes('English') ? LP_N[lrec.English?.level] ?? '' : '0';
    d.ita = langs.includes('Italian') ? LP_N[lrec.Italian?.level] ?? '' : '0';
    const rel = d.tlang === 'it' ? ['Italian'] : d.tlang === 'en' ? ['English'] : ['English', 'Italian'];
    const off = rel.some((l) => { const c = lrec[l]?.cert; return c && c !== 'None' && c !== 'EF SET' && !/DELF|DALF/i.test(c); });
    d.cert = off ? 'has' : rel.some((l) => lrec[l]?.cert === 'EF SET') ? 'ef' : 'none';
  }
  return {
    d, dips, exps, langs, lrec, now,
    goals: { interests: p.interests || '', reconv: p.openToCareerChange || '', cities: p.preferredCities || '' },
    callCtx: p.notes || '', airCtx: p.airtable || '',
  };
}

function timeline(n) {
  const { d, dips, exps, now } = n;
  const NOW_Y = now.getFullYear();
  const intake = +d.intake, items = [];
  const cur = now.getMonth() >= 8 ? NOW_Y : NOW_Y - 1;
  const ds = dips.filter((x) => yr(x.end) || x.ongoing).sort((a, b) => (a.ongoing ? 9999 : yr(a.end)) - (b.ongoing ? 9999 : yr(b.end)));
  const bac = ds.find((x) => /bac|high school|secondary|maturit|lycée|a-level|waec|ssce/i.test(x.title)) || ds.find((x) => !yr(x.start)) || ds[0];
  const bacY = bac && !bac.ongoing ? yr(bac.end) : null;
  const cover = new Map();
  ds.forEach((x) => {
    const st = yr(x.start), e = yr(x.end);
    if (x.ongoing) { const y0 = st || cur; items.push({ y0, y1: 'now', kind: 'study' }); for (let y = y0; y < intake; y++) cover.set(y, 'study'); return; }
    items.push({ y0: st || e, y1: e, kind: 'study' });
    if (st) for (let y = st; y < e; y++) cover.set(y, 'study');
  });
  exps.forEach((x) => {
    const f = yr(x.from); if (!f) return;
    const t = yr(x.to);
    for (let y = f; y < (t || intake); y++) if (!cover.has(y)) cover.set(y, 'work');
  });
  const st = d.status, since = now.getMonth() >= 8 ? NOW_Y : NOW_Y - 1;
  if (st && !['jobseek', 'none'].includes(st) && since) for (let y = since; y < intake; y++) if (!cover.has(y)) cover.set(y, 'status');
  const gaps = [];
  if (bacY) for (let y = bacY; y < intake; y++) if (!cover.has(y)) { const g = gaps[gaps.length - 1]; if (g && g.y1 === y) g.y1 = y + 1; else gaps.push({ y0: y, y1: y + 1 }); }
  const gapYears = gaps.reduce((sum, g) => sum + g.y1 - g.y0, 0);
  return { bacY, gapYears, gaps };
}

/** Score and alerts. `rules` = { fieldFit, alerts } from recommend.js; without it, field coherence is 10/20. */
export function computeScore(profile, { rules = null, now = new Date() } = {}) {
  const n = normalizeProfile(profile, now);
  const { d, dips } = n;
  const NOW_Y = now.getFullYear();
  const L = d.rlang, tr = (o) => o[L] || o.en;
  const age = +d.age || null, intake = +d.intake, level = d.level, eng = +d.eng || 0, ita = +d.ita || 0;
  const tl = timeline(n);
  const crit = [], alerts = [];
  const A = (lvl, t, dt) => alerts.push({ level: lvl, title: tr(t), detail: tr(dt) });
  const g = chronological(dips).filter((x) => x.gpa !== '' && x.gpa != null && !isNaN(+x.gpa)).at(-1);
  const gpa = g ? +g.gpa : null, scale = g ? String(g.scale || '20') : '20';

  let ac = 0, acN;
  if (gpa != null && ANCH[scale]) {
    const [p, e] = ANCH[scale];
    ac = gpa < p ? 0 : Math.round(7 + Math.min(1, (gpa - p) / (e - p)) * 33);
    acN = `${gpa} / ${scale} · ${g.title || 'Diploma'}`;
    if (gpa < p) A('high', T('GPA below pass level', 'Moyenne sous le seuil de réussite'), T('The latest average is below the usual pass mark of this scale; most Italian public universities will not admit.', 'La dernière moyenne est sous la note de passage ; la plupart des universités publiques italiennes refuseront.'));
    else if (ac < 20) A('medium', T('Average academic record', 'Dossier académique moyen'), T('Selective programmes rank on grades. Target open-access or less selective programmes too.', 'Les programmes sélectifs classent sur les notes. Viser aussi des cursus à accès libre ou moins sélectifs.'));
  } else {
    acN = tr(T('No GPA entered', 'Pas de moyenne saisie'));
    A('medium', T('GPA missing', 'Moyenne manquante'), T('Add the average for each diploma.', 'Ajouter la moyenne de chaque diplôme.'));
  }
  crit.push({ k: tr(T('Academic record', 'Dossier académique')), p: ac, m: 40, n: acN });

  const need = d.tlang === 'it' ? ita : d.tlang === 'en' ? eng : Math.max(eng, ita);
  const langName = d.tlang === 'it' ? tr(T('Italian', 'Italien')) : d.tlang === 'en' ? tr(T('English', 'Anglais')) : eng >= ita ? tr(T('English', 'Anglais')) : tr(T('Italian', 'Italien'));
  const cs = d.cert;
  let la = [0, 5, 11, 21, 25, 25][need];
  if (need >= 3) la -= cs === 'has' ? 0 : cs === 'preparing' ? 1 : cs === 'ef' ? 3 : 4;
  if (need < 3) A(need < 2 ? 'high' : 'medium', T(`${langName} level below B2`, `Niveau ${langName.toLowerCase()} sous B2`), T('Most programmes require B2 (IELTS ~6.0 / TOEFL ~80 for English). Plan a course and an official test.', 'La plupart des programmes exigent B2 (IELTS ~6,0 / TOEFL ~80). Prévoir cours et test officiel.'));
  else if (cs === 'preparing') A('low', T('Official certificate in preparation', 'Certificat officiel en préparation'), T('Book the test date so the result arrives before each programme’s application deadline.', 'Réserver la date du test pour que le résultat arrive avant la date limite de chaque programme.'));
  else if (cs === 'ef') A('medium', T('Applying with an EF SET test only', 'Candidature avec le seul test EF SET'), T('EF SET is not accepted by every university. Check each programme’s language requirements and target those that accept it, or keep an official test as a backup.', 'Le test EF SET n’est pas accepté par toutes les universités. Vérifier les exigences de chaque programme et cibler ceux qui l’acceptent, ou prévoir un test officiel en secours.'));
  else if (cs !== 'has') A('medium', T('No official language certificate', 'Pas de certificat de langue officiel'), T('A self-declared level is rarely accepted; book IELTS/TOEFL/Cambridge or CILS/CELI/PLIDA, or an EF SET test where the programme accepts it.', 'Le niveau déclaré est rarement accepté ; réserver IELTS/TOEFL/Cambridge ou CILS/CELI/PLIDA, ou un test EF SET si le programme l’accepte.'));
  if (d.tlang !== 'it' && ita < 2) A('low', T('Learn some Italian', 'Apprendre l’italien'), T('Even in English-taught courses, A2–B1 Italian helps daily life, internships and some exams.', 'Même en anglais, un niveau A2–B1 aide pour la vie quotidienne, les stages et certains examens.'));
  crit.push({ k: tr(T('Language readiness', 'Niveau de langue')), p: Math.max(0, la), m: 25, n: `${langName} ${LV[need]}${cs ? ' · ' + certTxt(cs, L) : ''}` });

  const fit = rules?.fieldFit;
  const fc = fit != null ? Math.round((fit / 100) * 20) : 10;
  crit.push({ k: tr(T('Field coherence', 'Cohérence du projet')), p: fc, m: 20, n: fit != null ? fit + '%' : tr(T('Estimate, see the Report step', 'Estimation, voir l’étape Rapport')) });

  const ageAt = age ? age + Math.max(0, intake - NOW_Y) : null, gap = tl.bacY ? tl.gapYears : null;
  let ts = gap == null ? 9 : [15, 13, 10, 7, 4][gap] ?? 2;
  if (gap != null && gap >= 1) {
    const yrs = tl.gaps.map((x) => (x.y1 - x.y0 > 1 ? `${x.y0}–${x.y1}` : `${x.y0}/${String(x.y1).slice(2)}`)).join(', ');
    A(gap >= 3 ? 'high' : gap >= 2 ? 'medium' : 'low', T(`${gap} gap year${gap > 1 ? 's' : ''} with no activity (${yrs})`, `${gap} année${gap > 1 ? 's' : ''} sans activité (${yrs})`), T('Admission committees ask what was done since the baccalaureate. Justify each year with certificates (work, training, courses).', 'Les commissions d’admission demandent ce qui a été fait depuis le bac. Justifier chaque année par des attestations (travail, formation, cours).'));
  }
  if (['jobseek', 'none'].includes(d.status)) A('medium', T('No current activity', 'Aucune activité actuelle'), T('Starting a course, an internship or a job before applying makes the file stronger and fills the timeline.', 'Commencer une formation, un stage ou un emploi avant la candidature renforce le dossier.'));
  if (ageAt) {
    const lim = level === 'bachelor' ? [24, 28] : [30, 35];
    if (ageAt >= lim[1]) { ts -= 5; A('high', T(`Age ${ageAt} at intake`, `${ageAt} ans à la rentrée`), T('Admission committees check that the study project is coherent with the career path; a strong motivation letter and a professional link are essential.', 'Les commissions d’admission vérifient la cohérence du projet avec le parcours ; lettre de motivation solide et lien professionnel indispensables.')); }
    else if (ageAt >= lim[0]) { ts -= 2; A('medium', T(`Age ${ageAt} at intake`, `${ageAt} ans à la rentrée`), T('Above the typical age for this level: explain the study plan clearly.', 'Au-dessus de l’âge habituel pour ce niveau : bien expliquer le projet.')); }
    if (ageAt < 18) A('medium', T('Minor at intake', 'Mineur à la rentrée'), T('Parental consent and guardian documents will be needed for enrolment.', 'Autorisation parentale et documents de tuteur requis pour l’inscription.'));
  }
  crit.push({ k: tr(T('Timeline and age', 'Parcours et âge')), p: Math.max(0, ts), m: 15, n: [gap != null ? `${gap} ${tr(T('gap year(s)', 'année(s) de rupture'))}` : tr(T('baccalaureate year missing', 'année du bac manquante')), ageAt ? `${tr(T('age', 'âge'))} ${ageAt}` : ''].filter(Boolean).join(' · ') });

  (rules?.alerts || []).forEach((a) => alerts.push({ level: ['high', 'medium', 'low'].includes(a.level) ? a.level : 'medium', title: a.title, detail: a.detail, rule: true }));
  const ordL = ['high', 'medium', 'low'];
  alerts.sort((a, b) => ordL.indexOf(a.level) - ordL.indexOf(b.level));
  const total = crit.reduce((sum, c) => sum + c.p, 0);
  const band = total >= 75 ? T('Strong match', 'Profil très compatible') : total >= 55 ? T('Good match', 'Profil compatible') : total >= 40 ? T('Moderate: needs work', 'Moyen : à renforcer') : T('Weak match', 'Faible compatibilité');
  return { total, band: tr(band), criteria: crit, alerts, gapYears: tl.gapYears, normalized: n };
}
