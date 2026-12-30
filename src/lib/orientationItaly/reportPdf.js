// JEEXPERT Orientation Italy: the PDF report, created in the browser from the student file.
import { jsPDF } from 'jspdf';
import { PDF_BRAND, PDF_FONT, continuationHeader, drawBrandFooter, drawBrandHeader, prepareBrand } from '../pdfBrand.js';
import { DOMAIN_EN } from './fieldRules.js';
import { chronological } from './orientationEngine.js';
import { spanLabel, timelineItems } from './orientationView.js';
import { countLabel, fieldReason, weakLabel } from './recommend.js';

const TEXT = {
  en: {
    title: 'Orientation report', country: 'Italy', student: 'Student', years: 'years', intake: 'intake',
    level: { bachelor: 'Bachelor', master: 'Master' },
    status: { study: 'Student', work: 'Employed', freelance: 'Freelancer', jobseek: 'Looking for a job' },
    facts: ['Current status', 'Academic level', 'Fields wanted', 'Residence', 'Languages', 'Teaching language'],
    teaching: { en: 'English', it: 'Italian', any: 'English or Italian' },
    langs: {}, langLevels: { Aucun: 'no level', Native: 'native' }, certs: { 'Autre certificat': 'other certificate' },
    acLevels: {
      'Pre Bac': 'Before the baccalaureate', 'Bac (en cours)': 'Baccalaureate, ongoing', 'Bac accompli': 'Baccalaureate, completed',
      'Bac +1': '1 year after the baccalaureate', 'Bac +2 (BTS / BTP / DUT / équivalent)': '2 years after the baccalaureate (BTS, BTP, DUT or similar)',
      'Bac +3 (en cours)': 'Bachelor level (Licence), ongoing', 'Bac +3 accompli (Licence)': 'Bachelor level (Licence), completed',
      'Bac +4 (en cours)': 'First year of Master, ongoing', 'Bac +5 (en cours – Master)': 'Master level, ongoing',
      'Bac +5 accompli (Master)': 'Master level, completed', 'Bac +6+ (Doctorat / PhD)': 'Doctorate (PhD)',
    },
    summary: 'Student profile', timeline: 'Timeline since the baccalaureate', gap: 'No activity declared', target: 'Goal: start in Italy',
    studies: 'Studies by diploma', diploma: 'Diploma', ongoing: 'ongoing', experience: 'Professional experience', job: 'Work experience',
    criteria: 'Score by criterion', scoreLabel: 'Score / 100', total: 'Total',
    alerts: 'Points to check', levels: { high: 'HIGH', medium: 'MEDIUM', low: 'NOTE' },
    fields: 'Recommended fields of study', career: 'Career change, based on work experience', match: 'Match with profile',
    latest: (d, mark, end) => `Latest diploma: ${d}${mark}${end}.`, ended: (y) => `, completed in ${y}`, running: ', ongoing',
    worked: (x) => `Work experience: ${x}.`, speaks: (x) => `Languages: ${x}.`, goal: (l, w, i) => `Goal: ${l}${w ? ` in ${w}` : ''}, ${i} intake.`,
    disclaimer: 'The match shows how well a field fits the student’s profile. It is not a chance of admission. Diplomas and transcripts were not checked. Always confirm the programme’s current official call.',
  },
  fr: {
    title: 'Rapport d’orientation', country: 'Italie', student: 'Étudiant', years: 'ans', intake: 'rentrée',
    level: { bachelor: 'Bachelor', master: 'Master' },
    status: { study: 'En études', work: 'En emploi', freelance: 'Indépendant', jobseek: 'Cherche un emploi' },
    facts: ['Situation actuelle', 'Niveau d’études', 'Domaines souhaités', 'Résidence', 'Langues', 'Langue d’enseignement'],
    teaching: { en: 'Anglais', it: 'Italien', any: 'Anglais ou italien' },
    langs: { English: 'Anglais', French: 'Français', Italian: 'Italien', Spanish: 'Espagnol', German: 'Allemand', Arabic: 'Arabe', Other: 'Autre' },
    langLevels: { Aucun: 'aucun niveau', Native: 'langue maternelle' }, certs: {}, acLevels: {},
    summary: 'Profil de l’étudiant', timeline: 'Parcours depuis le baccalauréat', gap: 'Aucune activité déclarée', target: 'Objectif : rentrée en Italie',
    studies: 'Études par diplôme', diploma: 'Diplôme', ongoing: 'en cours', experience: 'Expérience professionnelle', job: 'Expérience',
    criteria: 'Score par critère', scoreLabel: 'Score / 100', total: 'Total',
    alerts: 'Points à vérifier', levels: { high: 'ÉLEVÉ', medium: 'MOYEN', low: 'INFO' },
    fields: 'Filières recommandées', career: 'Reconversion, selon l’expérience', match: 'Lien avec le profil',
    latest: (d, mark, end) => `Dernier diplôme : ${d}${mark}${end}.`, ended: (y) => `, obtenu en ${y}`, running: ', en cours',
    worked: (x) => `Expérience : ${x}.`, speaks: (x) => `Langues : ${x}.`, goal: (l, w, i) => `Objectif : ${l}${w ? ` en ${w}` : ''}, rentrée ${i}.`,
    disclaimer: 'Le lien indique si une filière correspond au profil de l’étudiant. Ce n’est pas une chance d’admission. Les diplômes et relevés n’ont pas été vérifiés. Vérifiez toujours l’appel officiel en cours.',
  },
};

const has = (v) => v !== '' && v != null;
const join = (parts, sep) => parts.filter(has).join(sep);
const period = (from, to, ongoing) => (ongoing ? join([from, ongoing], ' – ') : from && to && from !== to ? `${from} – ${to}` : join([to || from], ''));

/** Everything the report says, as plain text. The drawing below adds no content. */
export function reportContent({ profile, rec, score, excluded = new Set(), counts = null, now = new Date() }) {
  const lang = profile.form.rlang === 'fr' ? 'fr' : 'en', t = TEXT[lang];
  const { d, dips, exps, langs, lrec } = score.normalized;
  // A domain chosen in the French list is printed in the language of the report.
  const domain = (v) => (lang === 'en' && DOMAIN_EN[v]) || v;
  const wishes = join([domain(d.primField), domain(d.altField)], ' / ');
  const intake = `${d.intake}/${+d.intake + 1}`;
  const languages = langs.map((l) => {
    const { level, cert } = lrec[l];
    return join([t.langs[l] || l, t.langLevels[level] || level, cert && cert !== 'None' ? `(${t.certs[cert] || cert})` : ''], ' ');
  }).join(', ');
  const mark = (x) => (has(x.gpa) ? `${x.gpa}/${x.scale}` : '');
  const ordered = chronological(dips.filter((x) => x.title));
  const latest = ordered.at(-1);
  const jobs = exps.map((x) => join([x.role, x.org], ', ')).filter(Boolean);
  const field = (x) => ({
    code: x.field.code, name: x.field.name[lang], italian: x.field.italian, fit: x.fit,
    weak: weakLabel(x, lang), reason: fieldReason(x, lang), about: x.field.about[lang], counts: countLabel(counts, x.field.code, lang),
  });
  const kept = (list) => list.filter((x) => !excluded.has(x.field.id)).map(field);
  const timeline = timelineItems(score.normalized, now, lang).items
    .map((x) => ({ when: spanLabel(x), kind: x.kind, title: x.kind === 'gap' ? t.gap : x.t, detail: x.s }));
  return {
    lang, title: t.title, name: d.name || t.student,
    intro: join([d.nat, d.age && `${d.age} ${t.years}`, t.level[d.level], `${t.intake} ${intake}`], '  ·  '),
    facts: [t.status[d.status], t.acLevels[d.acLevel] || d.acLevel, wishes, d.res, languages, t.teaching[d.tlang]].map((v, i) => [t.facts[i], v || '—']),
    summary: [
      latest && t.latest(latest.title, mark(latest) && ` (${mark(latest)})`, latest.ongoing ? t.running : latest.end ? t.ended(latest.end) : ''),
      jobs.length && t.worked(jobs.slice(0, 2).join(' ; ')),
      languages && t.speaks(languages),
      t.goal(t.level[d.level] || d.level, wishes, intake),
    ].filter(Boolean),
    timeline: timeline.length ? [...timeline, { when: d.intake, kind: 'target', title: t.target, detail: t.level[d.level] || '' }] : [],
    studies: ordered.map((x) => ({ title: x.title, detail: join([x.inst, period(x.start, x.end, x.ongoing && t.ongoing)], ' · '), mark: mark(x), text: x.desc })),
    experience: exps.map((x) => ({ title: join([x.role, x.org], ' · ') || t.job, detail: period(x.from, x.to, has(x.from) && !has(x.to) && t.ongoing), text: x.desc || '' })),
    score: { total: score.total, band: score.band },
    criteria: score.criteria.map((c) => ({ name: c.k, points: c.p, max: c.m, note: c.n })),
    alerts: score.alerts.map(({ level, title, detail }) => ({ level, title, detail })),
    fields: kept(rec.fields), career: kept(rec.career), disclaimer: t.disclaimer,
  };
}

/** `code` = reportCode() of the answers. */
export function reportFilename(name, code = '') {
  const safe = String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `JEEXPERT_Orientation_${safe || 'student'}${code && `-${code}`}.pdf`;
}

const { navy, azure, ink, muted, light, border } = PDF_BRAND;
const LEVEL = { high: { color: [184, 50, 50], fill: [251, 231, 231] }, medium: { color: [150, 96, 0], fill: [251, 241, 220] }, low: { color: [33, 122, 80], fill: [230, 244, 236] } };
const LEFT = 18, WIDTH = 174, RIGHT = LEFT + WIDTH, TOP = 38, BOTTOM = 270;
const lineHeight = (size) => size * 1.4 * 0.3528; // points -> mm, with the brand line height

/**
 * Text the PDF font can write. A character it does not know stops jsPDF or disappears, so: tabs become spaces,
 * symbols are dropped, a rare accent is dropped from its letter, and any other unknown letter stops the report.
 */
function writable(doc, value) {
  const { metadata } = doc.getFont(PDF_FONT, 'normal');
  const known = (ch) => ch === '\n' || metadata.characterToGlyph(ch.codePointAt(0)) > 0;
  const text = String(value).normalize('NFC').replace(/\r\n?/g, '\n').replace(/→/g, '-').replace(/[^\S\n]/gu, ' ');
  const chars = [...text].map((ch) => {
    if (known(ch)) return { ch, out: ch };
    const base = [...ch.normalize('NFKD')].filter((x) => !/\p{M}/u.test(x));
    if (base.length && base.every(known)) return { ch, out: base.join('') };
    return { ch, out: '', bad: /[\p{L}\p{N}]/u.test(ch) };
  });
  const bad = chars.flatMap((x, i) => (x.bad ? [i] : []));
  if (bad.length) throw Object.assign(new Error('The PDF font does not have these letters.'), { code: 'letters', text: chars.slice(bad[0], bad.at(-1) + 1).map((x) => x.ch).join('') });
  return chars.map((x) => x.out).join('').replace(/ {2,}/g, ' ');
}

/** Draws the report. Built apart from the upload so that tests check the same PDF. Throws { code: 'letters', text } for a text the PDF cannot write. */
export async function buildOrientationPdf(input, { assetLoader } = {}) {
  const c = reportContent(input), t = TEXT[c.lang];
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const brand = await prepareBrand(doc, { assetLoader });
  const date = (input.now || new Date()).toLocaleDateString(c.lang === 'fr' ? 'fr-FR' : 'en-GB');
  let y = drawBrandHeader(doc, brand, { title: c.title.toUpperCase(), subtitle: `${t.country.toUpperCase()}  /  ${date}` }) + 2;
  let heading = '';

  const font = (size, style = 'normal', color = ink) => { doc.setFont(PDF_FONT, style); doc.setFontSize(size); doc.setTextColor(...color); };
  const wrap = (text, width, size, style) => { font(size, style); return doc.splitTextToSize(writable(doc, text), width); };
  /** Texts -> lines ready to draw, with the height of each. */
  const lay = (blocks, width) => blocks.filter((b) => b.text).flatMap(({ text, size = 9, style = 'normal', color = ink, gap = 0 }) =>
    wrap(text, width, size, style).map((line, i) => ({ line, size, style, color, gap: i ? 0 : gap, h: lineHeight(size) + (i ? 0 : gap) })));
  const heightOf = (lines) => lines.reduce((sum, l) => sum + l.h, 0);
  const print = (l, x, top) => { font(l.size, l.style, l.color); doc.text(l.line, x, top + l.gap + l.size * 0.3528); };
  const newPage = () => { doc.addPage(); doc.setLineWidth(0.3); continuationHeader(doc); y = TOP; };
  /** Makes room for the next block. A section title waits here, so it is never left alone at the bottom. */
  const room = (h) => {
    if (y + h + (heading ? 13 : 0) > BOTTOM) newPage();
    if (!heading) return;
    font(13, 'bold', navy); doc.text(heading, LEFT, y + 4);
    doc.setFillColor(...azure); doc.rect(LEFT, y + 6.5, 16, 1, 'F');
    heading = ''; y += 13;
  };
  const section = (title, rows, draw) => { if (!rows.length) return; heading = title; rows.forEach(draw); y += 5; };
  /** A box kept whole on one page. A text longer than a page is written without a box, over several pages. */
  const card = (blocks, { fill, stroke, bar, side = 0, before } = {}) => {
    const lines = lay(blocks, WIDTH - 10 - side), h = heightOf(lines) + 6;
    if (h > BOTTOM - TOP - 13) {
      lines.forEach((l, i) => { room(l.h); if (!i) before?.(y); print(l, LEFT + 5, y); y += l.h; });
      y += 4;
      return;
    }
    room(h);
    if (fill) { doc.setFillColor(...fill); doc.roundedRect(LEFT, y, WIDTH, h, 2, 2, 'F'); }
    if (stroke) { doc.setDrawColor(...border); doc.setLineWidth(0.3); doc.roundedRect(LEFT, y, WIDTH, h, 2, 2, 'S'); }
    if (bar) { doc.setFillColor(...bar); doc.rect(LEFT, y, 1.5, h, 'F'); }
    before?.(y + 3);
    let top = y + 3;
    lines.forEach((l) => { print(l, LEFT + 5, top); top += l.h; });
    y += h + 3;
  };
  const atRight = (text, top, size, style, color) => { font(size, style, color); doc.text(text, RIGHT - 4, top + size * 0.3528, { align: 'right' }); };

  // Name and score
  const boxTop = y, scoreColor = c.score.total >= 55 ? azure : c.score.total >= 40 ? LEVEL.medium.color : LEVEL.high.color;
  const band = lay([{ text: c.score.band, size: 8.5, style: 'bold', color: navy }], 44);
  const boxHeight = 24 + heightOf(band);
  doc.setFillColor(...light); doc.roundedRect(RIGHT - 50, boxTop, 50, boxHeight, 2, 2, 'F');
  doc.setFillColor(...scoreColor); doc.rect(RIGHT - 50, boxTop, 50, 1.5, 'F');
  font(26, 'bold', navy); doc.text(String(c.score.total), RIGHT - 25, boxTop + 13, { align: 'center' });
  font(7.5, 'normal', muted); doc.text(t.scoreLabel, RIGHT - 25, boxTop + 18.5, { align: 'center' });
  let bandTop = boxTop + 20.5;
  band.forEach((l) => { font(l.size, l.style, l.color); doc.text(l.line, RIGHT - 25, bandTop + l.size * 0.3528, { align: 'center' }); bandTop += l.h; });
  const put = (blocks, x, top, width) => lay(blocks, width).reduce((at, l) => { print(l, x, at); return at + l.h; }, top);
  y = put([{ text: c.name, size: 20, style: 'bold', color: navy }, { text: c.intro, size: 9.5, color: muted, gap: 1 }], LEFT, y, 116) + 4;

  // Key facts, two by two, beside the score then under it
  for (let i = 0; i < c.facts.length; i += 2) {
    const ends = [0, 1].map((k) => put([
      { text: c.facts[i + k][0], size: 7.5, color: muted }, { text: c.facts[i + k][1], size: 9.5, style: 'bold' },
    ], LEFT + k * 60, y, 55));
    y = Math.max(...ends) + 2;
  }
  y = Math.max(y, boxTop + boxHeight) + 6;

  section(t.summary, c.summary.length ? [c.summary.join(' ')] : [], (text) => card([{ text, size: 9.5 }], { fill: light }));

  let dot = null; // where the line of the timeline starts, on the same page
  section(t.timeline, c.timeline, (x) => {
    const color = { gap: LEVEL.medium.color, work: navy }[x.kind] || azure;
    const lines = lay([{ text: x.title, size: 9.5, style: 'bold', color: x.kind === 'gap' ? color : ink }, { text: x.detail, size: 8.5, color: muted }], WIDTH - 36);
    const h = heightOf(lines) + 3, page = doc.getNumberOfPages();
    room(h);
    if (page !== doc.getNumberOfPages()) dot = null;
    const cy = y + 2.2;
    if (dot !== null) { doc.setDrawColor(...border); doc.setLineWidth(0.8); doc.line(LEFT + 27, dot + 2, LEFT + 27, cy - 2); }
    doc.setDrawColor(...color); doc.setLineWidth(0.8);
    doc.setFillColor(...(['gap', 'target'].includes(x.kind) ? [255, 255, 255] : color)); doc.circle(LEFT + 27, cy, 1.6, 'FD');
    font(9, 'bold', navy); doc.text(String(x.when), LEFT + 21, y + 3.3, { align: 'right' });
    let top = y;
    lines.forEach((l) => { print(l, LEFT + 34, top); top += l.h; });
    dot = cy; y += h;
  });

  const study = (x) => card([
    { text: x.title, size: 10, style: 'bold', color: navy }, { text: x.detail, size: 8.5, color: muted }, { text: x.text, size: 9, gap: 1 },
  ], { fill: light, bar: azure, side: x.mark ? 28 : 0, before: (top) => x.mark && atRight(x.mark, top, 13, 'bold', navy) });
  section(t.studies, c.studies, study);
  section(t.experience, c.experience, study);

  section(t.criteria, [c.criteria], (rows) => {
    const laid = rows.map((r) => lay([{ text: r.name, size: 9.5, style: 'bold' }, { text: r.note, size: 8, color: muted }], 64));
    room(laid.reduce((sum, l) => sum + heightOf(l) + 3, 0) + 10);
    rows.forEach((r, i) => {
      let top = y;
      laid[i].forEach((l) => { print(l, LEFT, top); top += l.h; });
      doc.setFillColor(...border); doc.roundedRect(LEFT + 70, y + 1, 78, 3.5, 1.7, 1.7, 'F');
      if (r.points > 0) { doc.setFillColor(...azure); doc.roundedRect(LEFT + 70, y + 1, Math.max(3.5, 78 * r.points / r.max), 3.5, 1.7, 1.7, 'F'); }
      font(9.5, 'bold', navy); doc.text(`${r.points} / ${r.max}`, RIGHT, y + 3.8, { align: 'right' });
      y = top + 3;
    });
    doc.setDrawColor(...navy); doc.setLineWidth(0.4); doc.line(LEFT, y, RIGHT, y);
    font(10.5, 'bold', navy); doc.text(`${t.total}  ·  ${c.score.band}`, LEFT, y + 6); doc.text(`${c.score.total} / 100`, RIGHT, y + 6, { align: 'right' });
    y += 9;
  });

  section(t.alerts, c.alerts, (a) => {
    const { color, fill } = LEVEL[a.level];
    card([{ text: a.title, size: 9.5, style: 'bold', color: navy }, { text: a.detail, size: 8.8 }], { fill, bar: color, side: 24, before: (top) => atRight(t.levels[a.level], top + 0.5, 7.5, 'bold', color) });
  });

  const recommended = (x) => card([
    { text: x.name, size: 10.5, style: 'bold', color: navy }, { text: `${x.code}  ·  ${x.italian}`, size: 8.5, color: muted },
    { text: x.weak, size: 8.8, style: 'bold', color: LEVEL.high.color, gap: 1 }, { text: x.reason, size: 9, gap: 1 },
    { text: x.about, size: 9 }, { text: x.counts, size: 8.5, color: muted, gap: 0.5 },
  ], { stroke: true, side: 42, before: (top) => { atRight(`${x.fit}%`, top, 14, 'bold', navy); atRight(t.match, top + 7, 7.5, 'normal', muted); } });
  section(t.fields, c.fields, recommended);
  section(t.career, c.career, recommended);

  const note = lay([{ text: c.disclaimer, size: 8, color: muted }], WIDTH);
  room(heightOf(note));
  note.forEach((l) => { print(l, LEFT, y); y += l.h; });

  drawBrandFooter(doc);
  return doc;
}
