import { useEffect, useState } from 'react';
import '../../../pages/operations/orientationItaly.css';
import { fetchClientFicheChoices } from '../../../lib/airtable.js';
import { ACADEMIC_LEVEL_OPTIONS } from '../../../lib/proposalItaly/academicProfile.js';
import { buildLanguageDescription } from '../../../lib/proposalItaly/recordDescriptions.js';
import { SCALE_OPTIONS, academicLines, ageFromBirthday } from '../../../lib/orientationItaly/orientationMapping.js';
import { DIP_TYPES } from '../../../lib/orientationItaly/orientationEngine.js';
import { LEVEL_LABELS } from '../../../lib/orientationItaly/orientationView.js';

const DIP_LABEL = { 'Engineering Degree': 'Engineering' };
const STATUS_OPTIONS = [['Student', 'Studying'], ['Employed', 'Employed'], ['Freelancer', 'Freelance'], ['Unemployed', 'Looking for work']];
const INTAKES = ['2026/2027', '2027/2028', 'Flexible'];
const CITY_TYPES = [
  ['large_international', 'Large international city (Milan, Rome, Turin)'],
  ['student_city', 'Student city (Bologna, Padua, Pisa)'],
  ['affordable_south', 'Affordable southern region (Naples, Palermo, Bari)'],
  ['no_preference', 'No preference'],
];
const FIELD_OPTIONS = ['Engineering', 'Computer engineering', 'Mechanical engineering', 'Civil engineering', 'Electrical / electronic engineering', 'Management engineering', 'Computer science', 'Data science & artificial intelligence', 'Mathematics', 'Physics', 'Chemistry', 'Biology & biotechnology', 'Environmental sciences', 'Agriculture & food science', 'Medicine', 'Dentistry', 'Pharmacy', 'Nursing & health professions', 'Veterinary medicine', 'Psychology', 'Economics', 'Business & management', 'Finance & accounting', 'Marketing', 'International relations & political science', 'Law', 'Communication & media', 'Languages & literature', 'Education', 'Tourism & hospitality', 'Architecture', 'Design', 'Fashion', 'Arts, music & performing arts', 'Sports science'];
const LP_LANGS = ['English', 'French', 'Italian', 'Spanish', 'German', 'Arabic', 'Other'];
const LP_LEVELS = ['Aucun', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'Native'];
const LP_CERTS = ['IELTS', 'TOEFL', 'TOEIC', 'Cambridge', 'Duolingo', 'DELF', 'DALF', 'None'];
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR + 5 - 1985 + 1 }, (_, i) => String(THIS_YEAR + 5 - i));
// missingForPrompt label -> field to outline in orange
const NEED_OF = {
  'Full name': 'name', 'Birthday or declared age': 'age', Nationality: 'nat', 'Current status': 'status',
  'Academic level': 'acLevel', 'Degree level': 'level', 'Primary field': 'primField', 'Language profile': 'langs',
};

const emptyDiploma = (diploma) => ({ diploma, name: '', institute: '', start: '', graduation: '', score: '', maxScore: '20', desc: '' });
const dipOrder = (d) => { const k = DIP_TYPES.indexOf(d.diploma); return k < 0 ? 99 : k; };
const tlangOf = (pl = []) => (pl.includes('EN') && pl.includes('IT') ? 'any' : pl.includes('EN') ? 'en' : pl.includes('IT') ? 'it' : '');
const TLANG_TO_PROGRAM = { en: ['EN'], it: ['IT'], any: ['EN', 'IT'], '': [] };

/**
 * The student file: the one form shared by Orientation Italy and the Proposal.
 * Render it inside a ".oi" element, which carries its styles.
 */
export default function StudentFileFields({ data, setData, missing = [], showNeeds = false }) {
  const [countries, setCountries] = useState(null);
  const sp = data.studentProfile, pr = data.studyPreferences, o = data.orientation;
  const setTop = (u) => setData((p) => ({ ...p, ...u }));
  const setSp = (u) => setData((p) => ({ ...p, studentProfile: { ...p.studentProfile, ...u } }));
  const setPr = (u) => setData((p) => ({ ...p, studyPreferences: { ...p.studyPreferences, ...u } }));
  const setO = (u) => setData((p) => ({ ...p, orientation: { ...p.orientation, ...u } }));
  const need = (key) => showNeeds && missing.some((m) => NEED_OF[m] === key);
  const fc = (key, extra = '') => `f ${extra} ${need(key) ? 'need' : ''}`;
  const computedAge = ageFromBirthday(o.birthday);
  const countryOptions = countries ? [...new Set([...countries, o.countryOfResidence].filter(Boolean))] : null;

  useEffect(() => {
    let alive = true;
    fetchClientFicheChoices().then((c) => alive && c.countryOfResidence.length && setCountries(c.countryOfResidence)).catch(() => {});
    return () => { alive = false; };
  }, []);

  const toggleDip = (type) => {
    const next = o.diplomas.some((d) => d.diploma === type)
      ? o.diplomas.filter((d) => d.diploma !== type)
      : [...o.diplomas, emptyDiploma(type)].sort((a, b) => dipOrder(a) - dipOrder(b));
    setData((p) => ({
      ...p,
      orientation: { ...p.orientation, diplomas: next },
      studentProfile: { ...p.studentProfile, obtainedDiploma: [...new Set(next.map((d) => d.diploma))] },
    }));
  };
  const setDip = (i, k, v) => setO({ diplomas: o.diplomas.map((d, j) => (j === i ? { ...d, [k]: v } : d)) });
  const setExp = (i, k, v) => setO({ experiences: o.experiences.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });

  const toggleLang = (lang) => {
    const sel = sp.languages || [];
    const nextSel = (sel.includes(lang) ? sel.filter((l) => l !== lang) : [...sel, lang]).sort((a, b) => LP_LANGS.indexOf(a) - LP_LANGS.indexOf(b));
    const map = new Map((sp.languageRecords || []).map((x) => [x.language, x]));
    const recs = nextSel.map((l) => map.get(l) || { language: l, level: '', certificate: '' });
    setSp({ languages: nextSel, languageRecords: recs, languageDescription: buildLanguageDescription(recs) });
  };
  const setLang = (i, k, v) => {
    const recs = sp.languageRecords.map((x, j) => (j === i ? { ...x, [k]: v } : x));
    setSp({ languageRecords: recs, languageDescription: buildLanguageDescription(recs) });
  };

  return (
    <>
      <fieldset><legend>Identity</legend><div className="row">
        <label className={fc('name', 'full')}>Full name<input type="text" data-write="" value={data.studentName} onChange={(e) => setTop({ studentName: e.target.value })} /></label>
        <label className="f">Email<input type="email" data-write="" value={data.email} onChange={(e) => setTop({ email: e.target.value })} /></label>
        <label className="f">Phone<input type="tel" data-write="" value={data.phone} onChange={(e) => setTop({ phone: e.target.value })} /></label>
        <label className="f">Birthday<input type="date" data-write="" value={o.birthday} onChange={(e) => setO({ birthday: e.target.value })} /></label>
        <label className={fc('age')}>Age<span className="h">if no birthday</span>
          <input type="number" data-write="" min={14} max={70} disabled={Boolean(computedAge)} value={computedAge || o.declaredAge} onChange={(e) => setO({ declaredAge: e.target.value })} />
        </label>
        <label className={fc('nat')}>Nationality<input type="text" data-write="" value={data.nationality} onChange={(e) => setTop({ nationality: e.target.value })} /></label>
        <label className="f">Country of residence
          {countryOptions ? (
            <select data-write="" value={o.countryOfResidence} onChange={(e) => setO({ countryOfResidence: e.target.value })}>
              <option value="">— Select —</option>
              {countryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          ) : (
            <input type="text" data-write="" value={o.countryOfResidence} onChange={(e) => setO({ countryOfResidence: e.target.value })} />
          )}
        </label>
      </div></fieldset>

      <fieldset><legend>Current status</legend><div className="row">
        <label className={fc('status')}>What the student does now
          <select data-write="" value={sp.currentStatus} onChange={(e) => setSp({ currentStatus: e.target.value })}>
            <option value="">— Select —</option>
            {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className={fc('acLevel')}>Academic Level
          <select data-write="" value={sp.academicLevel} onChange={(e) => setSp({ academicLevel: e.target.value })}>
            <option value="">— Select level —</option>
            {ACADEMIC_LEVEL_OPTIONS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
        </label>
        <label className="f">Field of previous studies<input type="text" data-write="" value={sp.fieldOfPreviousStudies} onChange={(e) => setSp({ fieldOfPreviousStudies: e.target.value })} /></label>
        <label className="f">Year of graduation<input type="number" data-write="" min={1900} max={2100} value={sp.yearOfGraduation} onChange={(e) => setSp({ yearOfGraduation: e.target.value })} /></label>
        {sp.currentStatus === 'Employed' && (
          <label className="f full">Current occupation<input type="text" data-write="" value={sp.currentOccupation} onChange={(e) => setSp({ currentOccupation: e.target.value })} /></label>
        )}
      </div></fieldset>

      <fieldset><legend>Obtained Diplomas</legend>
        <div className="dchips" role="group" aria-label="Obtained Diplomas">
          {DIP_TYPES.map((t) => (
            <button key={t} type="button" data-write="" aria-pressed={o.diplomas.some((x) => x.diploma === t)} onClick={() => toggleDip(t)}>{DIP_LABEL[t] || t}</button>
          ))}
        </div>
        {o.diplomas.length === 0 ? (
          <p className="emptyN">Select the diplomas the student has obtained or is preparing: a block to fill appears for each one.</p>
        ) : o.diplomas.map((x, i) => (
          <div className="dcard" key={`${x.diploma}-${i}`}>
            <div className="dh">{DIP_LABEL[x.diploma] || x.diploma}
              <button className="x" type="button" data-write="" aria-label={`Remove ${x.diploma}`} onClick={() => toggleDip(x.diploma)}>×</button>
            </div>
            <div className="dgrid">
              <label className="w2">Name of the diploma<input type="text" data-write="" value={x.name} placeholder={x.diploma === 'Bac' ? 'e.g. Sciences Mathématiques' : 'e.g. Computer Science'} onChange={(e) => setDip(i, 'name', e.target.value)} /></label>
              <label className="w2">Institute<input type="text" data-write="" value={x.institute} placeholder="School or university" onChange={(e) => setDip(i, 'institute', e.target.value)} /></label>
              <label>Start<input type="number" data-write="" value={x.start} placeholder={x.diploma === 'Bac' ? '—' : 'Year'} onChange={(e) => setDip(i, 'start', e.target.value)} /></label>
              <label>Graduation
                <select data-write="" value={x.graduation || ''} onChange={(e) => setDip(i, 'graduation', e.target.value)}>
                  <option value="">Year</option>
                  <option value="ongoing">Ongoing</option>
                  {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </label>
              <label>Average<input type="number" data-write="" step="0.01" value={x.score} placeholder="Score" onChange={(e) => setDip(i, 'score', e.target.value)} /></label>
              <label>Out of
                <select data-write="" value={x.maxScore || '20'} onChange={(e) => setDip(i, 'maxScore', e.target.value)}>
                  {SCALE_OPTIONS.map((s) => <option key={s} value={s}>/ {s}</option>)}
                </select>
              </label>
              <label className="w4">Transcript notes <textarea data-write="" value={x.desc} placeholder="Main subjects and marks (optional)" onChange={(e) => setDip(i, 'desc', e.target.value)} /></label>
            </div>
          </div>
        ))}
        {o.diplomas.length > 0 && <p className="descPrev">{academicLines(o.diplomas)}</p>}
      </fieldset>

      <fieldset><legend>Professional experience</legend>
        {o.experiences.map((x, i) => (
          <div className="item" key={i}>
            <div className="hd">Experience {i + 1}
              <button className="x" type="button" data-write="" aria-label={`Remove experience ${i + 1}`} onClick={() => setO({ experiences: o.experiences.filter((_, j) => j !== i) })}>×</button>
            </div>
            <div className="row">
              <label className="f">Role<input type="text" data-write="" value={x.role} onChange={(e) => setExp(i, 'role', e.target.value)} /></label>
              <label className="f">Organisation<input type="text" data-write="" value={x.org} onChange={(e) => setExp(i, 'org', e.target.value)} /></label>
              <label className="f">From (year)<input type="number" data-write="" value={x.from} onChange={(e) => setExp(i, 'from', e.target.value)} /></label>
              <label className="f">To (year) <span className="h">empty if ongoing</span><input type="number" data-write="" value={x.to} onChange={(e) => setExp(i, 'to', e.target.value)} /></label>
              <label className="f full">What they did<textarea data-write="" value={x.desc} onChange={(e) => setExp(i, 'desc', e.target.value)} /></label>
            </div>
          </div>
        ))}
        <button className="add" type="button" data-write="" onClick={() => setO({ experiences: [...o.experiences, { role: '', org: '', from: '', to: '', desc: '' }] })}>+ Add an experience</button>
      </fieldset>

      <fieldset><legend>Target</legend><div className="row">
        <label className={fc('level')}>Target program degree level
          <select data-write="" value={pr.targetDegreeLevel} onChange={(e) => setPr({ targetDegreeLevel: e.target.value })}>
            <option value="">— Select degree —</option>
            {Object.entries(LEVEL_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="f">Target intake
          <select data-write="" value={pr.intendedIntake} onChange={(e) => setPr({ intendedIntake: e.target.value })}>
            <option value="">— Select —</option>
            {INTAKES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <label className={fc('primField')}>Primary field<span className="h">Pick a general field or type your own</span>
          <input type="text" data-write="" list="oiFieldOpts" placeholder="e.g. Engineering, Economics, Medicine" value={pr.fieldOfStudyPrimary} onChange={(e) => setPr({ fieldOfStudyPrimary: e.target.value })} />
        </label>
        <label className="f">Alternative field <span className="h">(optional)</span>
          <input type="text" data-write="" list="oiFieldOpts" placeholder="e.g. Data Science, International Relations" value={pr.alternativeField} onChange={(e) => setPr({ alternativeField: e.target.value })} />
        </label>
        <label className="f full">What the student wants to study<span className="h">Subjects they like, the job they aim for, why: it helps the AI suggest the right fields</span>
          <textarea data-write="" rows={3} placeholder="e.g. Likes maths and coding, wants to work in software or data, open to management roles later" value={o.studyGoal} onChange={(e) => setO({ studyGoal: e.target.value })} />
        </label>
        <div className="f full"><span style={{ fontSize: 13, fontWeight: 500 }}>Open to a career change</span>
          <div className="chs" role="group" aria-label="Open to a career change">
            {['Yes', 'Maybe', 'No'].map((v) => (
              <button key={v} type="button" data-write="" aria-pressed={o.openToCareerChange === v} onClick={() => setO({ openToCareerChange: o.openToCareerChange === v ? '' : v })}>{v}</button>
            ))}
          </div>
        </div>
        <label className="f full">Other interests<input type="text" data-write="" value={o.otherInterests} onChange={(e) => setO({ otherInterests: e.target.value })} /></label>
        <label className="f">Preferred city type
          <select data-write="" value={pr.cityPreferenceType} onChange={(e) => setPr({ cityPreferenceType: e.target.value })}>
            <option value="">— Select —</option>
            {CITY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="f">Preferred city / university<input type="text" data-write="" value={pr.preferredCityUniversity} onChange={(e) => setPr({ preferredCityUniversity: e.target.value })} /></label>
        <datalist id="oiFieldOpts">{FIELD_OPTIONS.map((x) => <option key={x} value={x} />)}</datalist>
      </div></fieldset>

      <fieldset><legend>Languages</legend><div className="row">
        <label className="f">Teaching language wanted
          <select data-write="" value={tlangOf(pr.programLanguages)} onChange={(e) => setPr({ programLanguages: TLANG_TO_PROGRAM[e.target.value] })}>
            <option value="">— Select —</option>
            <option value="en">English</option>
            <option value="it">Italian</option>
            <option value="any">Either</option>
          </select>
        </label>
        <div className={`full langBox ${need('langs') ? 'need' : ''}`}>
          <span className="lpT">Language Profile</span>
          <div className="chs" role="group" aria-label="Languages">
            {LP_LANGS.map((l) => (
              <button key={l} type="button" data-write="" aria-pressed={(sp.languages || []).includes(l)} onClick={() => toggleLang(l)}>{l}</button>
            ))}
          </div>
          {(sp.languageRecords || []).map((x, i) => (
            <div className="lrow" key={x.language}>
              <label>Language<span className="ln">{x.language}</span></label>
              <label>Level
                <select data-write="" value={x.level || ''} onChange={(e) => setLang(i, 'level', e.target.value)}>
                  <option value="">Select level</option>
                  {LP_LEVELS.map((v) => <option key={v}>{v}</option>)}
                </select>
              </label>
              <label>Certificate
                <select data-write="" value={x.certificate || ''} onChange={(e) => setLang(i, 'certificate', e.target.value)}>
                  <option value="">Select certificate</option>
                  {[...new Set([...LP_CERTS, x.certificate].filter(Boolean))].map((v) => <option key={v}>{v}</option>)}
                </select>
              </label>
            </div>
          ))}
        </div>
      </div></fieldset>

      <fieldset><legend>Phone call notes</legend>
        <label className="f">Note<textarea data-write="" rows={2} placeholder="Anything the student said during the call" value={sp.note} onChange={(e) => setSp({ note: e.target.value })} /></label>
      </fieldset>
    </>
  );
}
