import { useEffect, useId, useState } from 'react';
import { fetchClientFicheChoices } from '../../../lib/airtable.js';
import { ACADEMIC_LEVEL_OPTIONS } from '../../../lib/proposalItaly/academicProfile.js';
import { buildLanguageDescription } from '../../../lib/proposalItaly/recordDescriptions.js';
import { SCALE_OPTIONS, ageFromBirthday } from '../../../lib/orientationItaly/orientationMapping.js';
import { DIP_TYPES } from '../../../lib/orientationItaly/orientationEngine.js';
import { NEED_SCORE } from '../../../lib/orientationItaly/orientationSteps.js';
import { LEVEL_LABELS } from '../../../lib/orientationItaly/orientationView.js';

const DIP_LABEL = { 'Engineering Degree': 'Ingénieur', PhD: 'Doctorat' };
const dipLabel = (d) => DIP_LABEL[d] || d;
const STATUS_OPTIONS = [['Student', 'En études'], ['Employed', 'En emploi'], ['Freelancer', 'Indépendant'], ['Unemployed', 'Cherche un emploi']];
const INTAKES = ['2026/2027', '2027/2028', 'Flexible'].map((v) => [v, v]);
const CITY_TYPES = [['large_international', 'Grande ville'], ['student_city', 'Ville étudiante'], ['affordable_south', 'Sud abordable'], ['no_preference', 'Sans préférence']];
const CAREER = [['Yes', 'Oui'], ['Maybe', 'Peut-être'], ['No', 'Non']];
const TEACHING = [['en', 'Anglais'], ['it', 'Italien'], ['any', 'Les deux']];
const TLANG_TO_PROGRAM = { en: ['EN'], it: ['IT'], any: ['EN', 'IT'], '': [] };
const tlangOf = (pl = []) => (pl.includes('EN') && pl.includes('IT') ? 'any' : pl.includes('EN') ? 'en' : pl.includes('IT') ? 'it' : '');
const DOMAINS = ['Ingénierie', 'Génie informatique', 'Génie mécanique', 'Génie civil', 'Génie électrique et électronique', 'Génie industriel et management', 'Informatique', 'Data science et intelligence artificielle', 'Mathématiques', 'Physique', 'Chimie', 'Biologie et biotechnologies', 'Sciences de l’environnement', 'Agronomie et agroalimentaire', 'Médecine', 'Dentisterie', 'Pharmacie', 'Soins infirmiers et santé', 'Médecine vétérinaire', 'Psychologie', 'Économie', 'Gestion et management', 'Finance et comptabilité', 'Marketing', 'Relations internationales et sciences politiques', 'Droit', 'Communication et médias', 'Langues et littérature', 'Éducation', 'Tourisme et hôtellerie', 'Architecture', 'Design', 'Mode', 'Arts et musique', 'Sciences du sport'];
const LP_LANGS = ['English', 'French', 'Italian', 'Spanish', 'German', 'Arabic', 'Other'];
const LANG_LABEL = { English: 'Anglais', French: 'Français', Italian: 'Italien', Spanish: 'Espagnol', German: 'Allemand', Arabic: 'Arabe', Other: 'Autre' };
const langLabel = (l) => LANG_LABEL[l] || l;
const LEVELS = [['Aucun', 'Aucun'], ...['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((v) => [v, v]), ['Native', 'Maternelle']];
const CERTS = {
  English: ['IELTS', 'TOEFL', 'TOEIC', 'Cambridge', 'Duolingo', 'EF SET'], French: ['DELF', 'DALF', 'TCF', 'TEF'], Italian: ['CILS', 'CELI', 'PLIDA', 'Cert.it'],
  Spanish: ['DELE', 'SIELE'], German: ['Goethe', 'TestDaF', 'telc'],
};
const emptyDiploma = (diploma) => ({ diploma, name: '', institute: '', start: '', graduation: '', score: '', maxScore: '20', desc: '' });
const dipOrder = (d) => { const k = DIP_TYPES.indexOf(d.diploma); return k < 0 ? 99 : k; };

// What can be typed in the number fields: digits only, and one decimal point.
const digits = (v) => v.replace(/\D/g, '');
const decimal = (v) => v.replace(',', '.').replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
const badYear = (v) => (v && !(+v > 1900 && +v < 2100) ? 'Saisis une année, ex. 2025.' : '');
const badEnd = (start, end) => badYear(end) || (start && end && +end < +start ? 'La fin est avant le début.' : '');

const Star = () => <span className="star" title="Compte dans le dossier"> ★</span>;

/** One question. `need` is its label in missingForPrompt(): a star, and the target of "Il manque". */
function Field({ label, need, w = '', help, error, children }) {
  const id = useId();
  return (
    <div className={`f ${w}`} data-need={need}>
      <label htmlFor={id}>{label}{need && <Star />}</label>
      {children({ id, 'data-write': '', 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}e` : undefined })}
      {error && <p className="err" id={`${id}e`}>{error}</p>}
      {help && !error && <p className="help">{help}</p>}
    </div>
  );
}

/** `check` returns an error, shown once the user leaves the field. */
function Text({ value, onChange, clean = (v) => v, check, label, need, w, help, ...input }) {
  const [left, setLeft] = useState(true);
  const error = left && check ? check(value) : '';
  return (
    <Field label={label} need={need} w={w} help={help} error={error}>
      {(p) => <input type="text" {...p} {...input} value={value ?? ''} onFocus={() => setLeft(Boolean(error))} onBlur={() => setLeft(true)} onChange={(e) => onChange(clean(e.target.value))} />}
    </Field>
  );
}

function Area({ value, onChange, label, ...input }) {
  return <Field label={label} w="w">{(p) => <textarea {...p} {...input} value={value} onChange={(e) => onChange(e.target.value)} />}</Field>;
}

function Select({ value, onChange, options, empty = 'Choisir', label, need, w }) {
  return (
    <Field label={label} need={need} w={w}>
      {(p) => (
        <select {...p} value={value} onChange={(e) => onChange(e.target.value)}>
          {empty && <option value="">{empty}</option>}
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      )}
    </Field>
  );
}

/** One choice among a few; a second click removes it. */
function Chips({ value, onChange, options, label, need, segmented = false }) {
  const id = useId();
  return (
    <div className="f w" role="group" aria-labelledby={id} data-need={need}>
      <span className="lab" id={id}>{label}{need && <Star />}</span>
      <div className={segmented ? 'seg' : 'chips'}>
        {options.map(([v, l]) => (
          <button key={v} type="button" className={segmented ? '' : 'chip'} data-write="" aria-pressed={value === v} onClick={() => onChange(value === v ? '' : v)}>{l}</button>
        ))}
      </div>
    </div>
  );
}

function Multi({ values, onToggle, options, label, need }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} data-need={need} className="gap">
      <span className="lab" id={id}>{label}<Star /></span>
      <div className="chips">
        {options.map((v) => <button key={v} type="button" className="chip" data-write="" aria-pressed={values.includes(v)} onClick={() => onToggle(v)}>{dipLabel(langLabel(v))}</button>)}
      </div>
    </div>
  );
}

/** One step (0 to 3) of the student file shared by Orientation Italy, the Proposal and the CRM (which asks name, contact and age itself: `contact` false). */
export default function StudentFileFields({ step, data, setData, notify, contact = true }) {
  const [choices, setChoices] = useState(null);
  const sp = data.studentProfile, pr = data.studyPreferences, o = data.orientation;
  const setTop = (u) => setData((p) => ({ ...p, ...u }));
  const setSp = (u) => setData((p) => ({ ...p, studentProfile: { ...p.studentProfile, ...u } }));
  const setPr = (u) => setData((p) => ({ ...p, studyPreferences: { ...p.studyPreferences, ...u } }));
  const setO = (u) => setData((p) => ({ ...p, orientation: { ...p.orientation, ...u } }));

  useEffect(() => {
    let alive = true;
    fetchClientFicheChoices().then((c) => alive && setChoices(c)).catch(() => {});
    return () => { alive = false; };
  }, []);

  if (step === 0) {
    const age = ageFromBirthday(o.birthday);
    const countries = [...new Set([...(choices?.countryOfResidence || []), o.countryOfResidence].filter(Boolean))].map((c) => [c, c]);
    return (
      <>
        <section className="card"><h2>Identité</h2><div className="grid">
          {contact && <>
          <Text w="w" label="Nom complet" need="Full name" placeholder="Prénom et nom" value={data.studentName} onChange={(v) => setTop({ studentName: v })} />
          <Text label="Email" type="email" placeholder="nom@exemple.com" value={data.email} onChange={(v) => setTop({ email: v })} check={(v) => (v && !/^\S+@\S+\.\S+$/.test(v) ? 'Saisis une adresse e-mail valide.' : '')} />
          <Text label="Téléphone" type="tel" placeholder="+216 …" value={data.phone} onChange={(v) => setTop({ phone: v })} />
          </>}
          <Text label="Date de naissance" need="Birthday or declared age" type="date" min="1930-01-01" value={o.birthday} help={age && `${age} ans`} onChange={(v) => setO({ birthday: v })} />
          {contact && !age && <Text label="Ou son âge" inputMode="numeric" maxLength={2} clean={digits} placeholder="Ex. 22" help="Si la date de naissance est inconnue" value={o.declaredAge} onChange={(v) => setO({ declaredAge: v })} check={(v) => (v && (+v < 14 || +v > 80) ? 'Vérifie l’âge.' : '')} />}
          <Text label="Nationalité" need="Nationality" list="oiNat" placeholder="Ex. Tunisia" value={data.nationality} onChange={(v) => setTop({ nationality: v })} />
          {countries.length
            ? <Select label="Pays de résidence" options={countries} value={o.countryOfResidence} onChange={(v) => setO({ countryOfResidence: v })} />
            : <Text label="Pays de résidence" value={o.countryOfResidence} onChange={(v) => setO({ countryOfResidence: v })} />}
          <datalist id="oiNat">{(choices?.nationality || []).map((x) => <option key={x} value={x} />)}</datalist>
        </div></section>
        <section className="card"><h2>Situation</h2><div className="grid">
          <Chips label="Situation actuelle" need="Current status" options={STATUS_OPTIONS} value={sp.currentStatus} onChange={(v) => setSp({ currentStatus: v })} />
          {sp.currentStatus === 'Employed' && <Text w="w" label="Métier actuel" placeholder="Ex. Comptable" value={sp.currentOccupation} onChange={(v) => setSp({ currentOccupation: v })} />}
        </div></section>
      </>
    );
  }

  const domains = <datalist id="oiDomains">{DOMAINS.map((x) => <option key={x} value={x} />)}</datalist>;

  if (step === 1) {
    const withDiplomas = (p, diplomas) => ({
      ...p,
      orientation: { ...p.orientation, diplomas },
      studentProfile: { ...p.studentProfile, obtainedDiploma: [...new Set(diplomas.map((d) => d.diploma))] },
    });
    const addDip = (...rows) => setData((p) => withDiplomas(p, [...p.orientation.diplomas.filter((d) => d.diploma !== rows[0].diploma), ...rows].sort((a, b) => dipOrder(a) - dipOrder(b))));
    const toggleDip = (type) => {
      const rows = o.diplomas.filter((d) => d.diploma === type);
      if (!rows.length) { addDip(emptyDiploma(type)); return; }
      setData((p) => withDiplomas(p, p.orientation.diplomas.filter((d) => d.diploma !== type)));
      if (rows.some((d) => d.name || d.institute || d.start || d.graduation || d.score || d.desc)) notify(`${dipLabel(type)} retiré`, () => addDip(...rows));
    };
    const setDip = (i, k, v) => setO({ diplomas: o.diplomas.map((d, j) => (j === i ? { ...d, [k]: v } : d)) });
    const setExp = (i, k, v) => setO({ experiences: o.experiences.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });
    const removeExp = (i) => {
      const row = o.experiences[i];
      setO({ experiences: o.experiences.filter((_, j) => j !== i) });
      if (Object.values(row).some(Boolean)) notify('Expérience supprimée', () => setData((p) => ({ ...p, orientation: { ...p.orientation, experiences: [...p.orientation.experiences.slice(0, i), row, ...p.orientation.experiences.slice(i)] } })));
    };
    const year = { inputMode: 'numeric', maxLength: 4, clean: digits, placeholder: 'Année', w: 's' };
    return (
      <>
        <section className="card"><h2>Études</h2><div className="grid">
          <Select w="w" label="Niveau d’études" need="Academic level" options={ACADEMIC_LEVEL_OPTIONS.map((x) => [x.value, x.label])} value={sp.academicLevel} onChange={(v) => setSp({ academicLevel: v })} />
          <Text label="Domaine d’études" list="oiDomains" value={sp.fieldOfPreviousStudies} onChange={(v) => setSp({ fieldOfPreviousStudies: v })} />
          <Text {...year} w="" label="Année du dernier diplôme" placeholder="Ex. 2025" value={sp.yearOfGraduation} check={badYear} onChange={(v) => setSp({ yearOfGraduation: v })} />
          {domains}
        </div></section>
        <section className="card"><h2>Diplômes</h2><p className="muted">Choisis chaque diplôme obtenu ou en cours. Une seule moyenne suffit.</p>
          <Multi label="Diplômes" need="At least one diploma" options={DIP_TYPES} values={o.diplomas.map((d) => d.diploma)} onToggle={toggleDip} />
          {o.diplomas.map((x, i) => {
            const ongoing = x.graduation === 'ongoing';
            return (
              <div className="sub" key={`${x.diploma}-${i}`}><h3>{dipLabel(x.diploma)}</h3><div className="grid">
                <Text label="Spécialité" value={x.name} onChange={(v) => setDip(i, 'name', v)} />
                <Text label="Établissement" value={x.institute} onChange={(v) => setDip(i, 'institute', v)} />
                <Text {...year} label="Début" value={String(x.start ?? '')} check={badYear} onChange={(v) => setDip(i, 'start', v)} />
                {ongoing
                  ? <Text w="s" label="Fin" value="" placeholder="En cours" disabled onChange={() => {}} />
                  : <Text {...year} label="Fin" value={String(x.graduation ?? '')} check={(v) => badEnd(x.start, v)} onChange={(v) => setDip(i, 'graduation', v)} />}
                <label className="check"><input type="checkbox" data-write="" checked={ongoing} onChange={(e) => setDip(i, 'graduation', e.target.checked ? 'ongoing' : '')} />En cours</label>
                <Text w="s" label="Moyenne" need={NEED_SCORE} inputMode="decimal" clean={decimal} placeholder="Ex. 13,5" value={String(x.score ?? '')} check={(v) => (v && +v > +(x.maxScore || 20) ? `La moyenne dépasse ${x.maxScore || 20}.` : '')} onChange={(v) => setDip(i, 'score', v)} />
                <Select w="s" label="Sur" empty="" options={SCALE_OPTIONS.map((s) => [s, s])} value={x.maxScore || '20'} onChange={(v) => setDip(i, 'maxScore', v)} />
                <Area label="Matières et notes" placeholder="Ex. Mathématiques 15, Physique 13" value={x.desc} onChange={(v) => setDip(i, 'desc', v)} />
              </div></div>
            );
          })}
        </section>
        <section className="card"><h2>Expériences</h2>
          {o.experiences.length === 0 && <p className="muted">Stages et emplois d’été comptent aussi.</p>}
          {o.experiences.map((x, i) => (
            <div className="sub" key={i}>
              <div className="line"><h3>Expérience {i + 1}</h3><button type="button" className="link push" data-write="" onClick={() => removeExp(i)}>Supprimer</button></div>
              <div className="grid">
                <Text label="Poste" value={x.role} onChange={(v) => setExp(i, 'role', v)} />
                <Text label="Entreprise" value={x.org} onChange={(v) => setExp(i, 'org', v)} />
                <Text {...year} label="De" value={String(x.from ?? '')} check={badYear} onChange={(v) => setExp(i, 'from', v)} />
                <Text {...year} label="À" help="Vide = actuel" value={String(x.to ?? '')} check={(v) => badEnd(x.from, v)} onChange={(v) => setExp(i, 'to', v)} />
                <Area label="Missions" value={x.desc} onChange={(v) => setExp(i, 'desc', v)} />
              </div>
            </div>
          ))}
          <button type="button" className="btn gap" data-write="" onClick={() => setO({ experiences: [...o.experiences, { role: '', org: '', from: '', to: '', desc: '' }] })}>Ajouter une expérience</button>
        </section>
      </>
    );
  }

  if (step === 2) {
    return (
      <>
        <section className="card"><h2>Études visées</h2><div className="grid">
          <Chips label="Niveau visé" need="Degree level" options={Object.entries(LEVEL_LABELS)} value={pr.targetDegreeLevel} onChange={(v) => setPr({ targetDegreeLevel: v })} />
          <Chips label="Rentrée" options={INTAKES} value={pr.intendedIntake} onChange={(v) => setPr({ intendedIntake: v })} />
          <Text label="Domaine principal" need="Primary field" list="oiDomains" placeholder="Tape pour voir les suggestions" value={pr.fieldOfStudyPrimary} onChange={(v) => setPr({ fieldOfStudyPrimary: v })} />
          <Text label="Deuxième choix" list="oiDomains" placeholder="Tape pour voir les suggestions" value={pr.alternativeField} onChange={(v) => setPr({ alternativeField: v })} />
          {domains}
        </div></section>
        <section className="card"><h2>Ville</h2><div className="grid">
          <Chips label="Type de ville" options={CITY_TYPES} value={pr.cityPreferenceType} onChange={(v) => setPr({ cityPreferenceType: v })} />
          <Text w="w" label="Ville ou université" placeholder="Ex. Bologne, Turin" value={pr.preferredCityUniversity} onChange={(v) => setPr({ preferredCityUniversity: v })} />
        </div></section>
        <section className="card"><h2>Motivation</h2><div className="grid">
          <Area label="Ce qu’il aime, le métier visé" value={o.studyGoal} onChange={(v) => setO({ studyGoal: v })} />
          <Text w="w" label="Autres intérêts" value={o.otherInterests} onChange={(v) => setO({ otherInterests: v })} />
          <Chips label="Prêt à changer de domaine ?" options={CAREER} value={o.openToCareerChange} onChange={(v) => setO({ openToCareerChange: v })} />
        </div></section>
      </>
    );
  }

  const records = sp.languageRecords || [];
  const setLangs = (recs) => setSp({ languages: recs.map((x) => x.language), languageRecords: recs, languageDescription: buildLanguageDescription(recs) });
  const toggleLang = (language) => {
    const row = records.find((x) => x.language === language);
    if (row) {
      setLangs(records.filter((x) => x !== row));
      if (row.level || row.certificate) notify(`${langLabel(language)} retiré`, () => setLangs(records));
    } else {
      setLangs([...records, { language, level: '', certificate: '' }].sort((a, b) => LP_LANGS.indexOf(a.language) - LP_LANGS.indexOf(b.language)));
    }
  };
  const setLang = (i, k, v) => setLangs(records.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <>
      <section className="card"><h2>Langues parlées</h2><p className="muted">Choisis les langues, puis le niveau de chacune.</p>
        <Multi label="Langues parlées" need="Language profile" options={LP_LANGS} values={records.map((x) => x.language)} onToggle={toggleLang} />
        {records.map((x, i) => {
          const cert = x.certificate === 'None' ? '' : x.certificate || '';
          return (
            <div className="sub" key={x.language}><h3>{langLabel(x.language)}</h3><div className="grid">
              <Chips segmented label="Niveau" options={LEVELS} value={x.level} onChange={(v) => setLang(i, 'level', v)} />
              <Select label="Certificat" empty="Pas de certificat" options={[...new Set([...(CERTS[x.language] || []), 'Autre certificat', cert].filter(Boolean))].map((c) => [c, c])} value={cert} onChange={(v) => setLang(i, 'certificate', v)} />
            </div></div>
          );
        })}
      </section>
      <section className="card"><h2>Cours et appel</h2><div className="grid">
        <Chips label="Langue des cours en Italie" options={TEACHING} value={tlangOf(pr.programLanguages)} onChange={(v) => setPr({ programLanguages: TLANG_TO_PROGRAM[v] })} />
        <Area label="Notes de l’appel" placeholder="Ce que l’étudiant a précisé au téléphone" value={sp.note} onChange={(v) => setSp({ note: v })} />
      </div></section>
    </>
  );
}
