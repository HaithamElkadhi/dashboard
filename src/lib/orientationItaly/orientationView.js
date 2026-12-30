// Display helpers for the Orientation — Italy page, copied from the artifact's results panel.
// Display only: the score, alerts and prompt come from orientationEngine.js, unchanged.

const yr = (v) => {
  const n = parseInt(v, 10);
  return n > 1900 && n < 2100 ? n : null;
};

const WORDS = {
  fr: { avg: 'Moyenne', ongoing: 'en cours', diploma: 'Diplôme', work: 'Expérience' },
  en: { avg: 'Average', ongoing: 'ongoing', diploma: 'Diploma', work: 'Work experience' },
};

/** Timeline rows since the baccalaureate (studies, work, gaps), as the artifact draws them. */
export function timelineItems(normalized, now = new Date(), lang = 'fr') {
  const w = WORDS[lang] || WORDS.fr;
  const gpaTxt = (x) => (x.gpa !== '' && x.gpa != null ? `${w.avg} ${x.gpa}/${x.scale || '20'}` : '');
  const { d, dips, exps } = normalized;
  const NOW_Y = now.getFullYear();
  const intake = +d.intake, items = [];
  const cur = now.getMonth() >= 8 ? NOW_Y : NOW_Y - 1;
  const ds = dips.filter((x) => yr(x.end) || x.ongoing).sort((a, b) => (a.ongoing ? 9999 : yr(a.end)) - (b.ongoing ? 9999 : yr(b.end)));
  const bac = ds.find((x) => /bac|high school|secondary|maturit|lycée|a-level|waec|ssce/i.test(x.title)) || ds.find((x) => !yr(x.start)) || ds[0];
  const bacY = bac && !bac.ongoing ? yr(bac.end) : null;
  const cover = new Map();
  ds.forEach((x) => {
    const s = yr(x.start), e = yr(x.end);
    if (x.ongoing) {
      const y0 = s || cur;
      items.push({ y0, y1: 'now', kind: 'study', t: x.title || w.diploma, s: [x.inst, w.ongoing, gpaTxt(x)].filter(Boolean).join(' · ') });
      for (let y = y0; y < intake; y++) cover.set(y, 'study');
      return;
    }
    items.push({ y0: s || e, y1: e, kind: 'study', t: x.title || w.diploma, s: [x.inst, gpaTxt(x)].filter(Boolean).join(' · ') });
    if (s) for (let y = s; y < e; y++) cover.set(y, 'study');
  });
  exps.forEach((x) => {
    const f = yr(x.from);
    if (!f) return;
    const t = yr(x.to);
    items.push({ y0: f, y1: t || 'now', kind: 'work', t: [x.role, x.org].filter(Boolean).join(' · ') || w.work, s: '' });
    for (let y = f; y < (t || intake); y++) if (!cover.has(y)) cover.set(y, 'work');
  });
  const st = d.status;
  if (st && !['jobseek', 'none'].includes(st)) for (let y = cur; y < intake; y++) if (!cover.has(y)) cover.set(y, 'status');
  const gaps = [];
  if (bacY) for (let y = bacY; y < intake; y++) if (!cover.has(y)) {
    const g = gaps[gaps.length - 1];
    if (g && g.y1 === y) g.y1 = y + 1; else gaps.push({ y0: y, y1: y + 1 });
  }
  gaps.forEach((g) => items.push({ y0: g.y0, y1: g.y1, kind: 'gap', t: '', s: '' }));
  items.sort((a, b) => a.y0 - b.y0 || (a.kind === 'gap') - (b.kind === 'gap'));
  const bacItem = items.find((i) => i.y1 === bacY && i.kind === 'study');
  return { items: items.filter((x) => !bacY || x === bacItem || x.y1 === 'now' || x.y1 >= bacY), bacY };
}

export const spanLabel = (x) => (x.y1 === 'now' ? `${x.y0}–` : x.y0 === x.y1 ? `${x.y1}` : `${x.y0}–${String(x.y1).slice(-2)}`);

export const STATUS_LABELS = {
  study: 'En études',
  work: 'En emploi',
  freelance: 'Indépendant',
  jobseek: 'Cherche un emploi',
};

export const LEVEL_LABELS = { bachelor: 'Bachelor', master: 'Master', researcher: 'Chercheur', phd: 'Doctorat', 'formation-prof': 'Formation professionnelle' };
