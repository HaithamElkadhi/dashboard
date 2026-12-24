import { useId, useRef, useState } from 'react';
import Modal from '../Modal.jsx';
import { createLeadProspect } from '../../lib/airtable.js';
import { INTEREST_LEVELS } from '../../lib/config.js';
import { Field, ErrorMessage, buttonClass, primaryClass } from '../prospection/controls.jsx';
import { Card, PillButton, Select, TextArea, TextInput } from '../operations/proposalItaly/shared.jsx';
import { PlusIcon, TrashIcon } from '../icons.jsx';

const airtableStatuses = [
  ['Student', 'Études'], ['Employed', 'Emploi'], ['Freelancer', 'Freelance'], ['Unemployed', 'Recherche d’emploi'],
];
const statuses = [...airtableStatuses, ['internship', 'Stage'], ['training', 'Formation'], ['inactive', 'Aucune activité']];
const diplomas = ['Bac', 'BTS', 'BTP', 'Licence', 'Master', 'Engineering Degree', 'PhD'];
const languages = [['English', 'Anglais'], ['Italian', 'Italien']];
const levels = ['Aucun', 'A2', 'B1', 'B2', 'C1', 'C2'];
const year = new Date().getFullYear();

function LeadInput({ label, ...props }) {
  return <Field label={label}><TextInput {...props} /></Field>;
}

function LeadSelect({ options, ...props }) {
  const choices = options.map(option => {
    const [value, label] = Array.isArray(option) ? option : [option, option];
    return { value, label };
  });
  return <Select options={choices} placeholder="Sélectionner" {...props} />;
}

function Section({ title, action, children }) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-2 border-b border-border bg-canvas/60 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-navy">{title}</h3>
        {action}
      </div>
      <div className="space-y-3 p-3 sm:p-4">{children}</div>
    </Card>
  );
}

function Rows({ label, columns, children }) {
  return (
    <table aria-label={label} className="block w-full text-left md:table md:table-fixed">
      <thead className="sr-only md:not-sr-only md:table-header-group">
        <tr>{columns.map(([name, width]) => (
          <th key={name} scope="col" className={`px-1.5 pb-2 text-xs font-medium text-text-muted ${width || ''}`}>{name}</th>
        ))}</tr>
      </thead>
      <tbody className="block space-y-3 md:table-row-group md:space-y-0">{children}</tbody>
    </table>
  );
}

const rowClass = 'grid grid-cols-2 gap-2 rounded-xl border border-border bg-canvas p-3 md:table-row md:border-0 md:bg-transparent';

function Cell({ label, children, wide = false }) {
  return (
    <td className={`block min-w-0 md:table-cell md:px-1.5 md:py-1 md:align-top ${wide ? 'col-span-2' : ''}`}>
      {label && <span aria-hidden="true" className="mb-1 block text-xs text-text-muted md:hidden">{label}</span>}
      {children}
    </td>
  );
}

function RowAction({ label, onClick, remove = false }) {
  const Icon = remove ? TrashIcon : PlusIcon;
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className={`${buttonClass} gap-1.5 ${remove ? 'w-11 px-2 text-red-700' : 'text-navy'}`}>
      <Icon size={16} />
      {!remove && label}
    </button>
  );
}

// `initial` pre-fills the form (e.g. converting a Facebook Ads lead); every field stays editable.
export default function AddLeadModal({ onClose, onSaved, initial = {}, title = 'Ajouter un lead' }) {
  const formId = useId();
  const nextId = useRef(1);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [academic, setAcademic] = useState(diplomas.map(diploma => ({
    id: diploma,
    diploma,
    selected: (initial.diplomas || []).includes(diploma),
  })));
  const [experience, setExperience] = useState([]);
  const close = () => { if (!saving.current) onClose(); };

  async function submit(event) {
    event.preventDefault();
    if (saving.current) return;
    const form = new FormData(event.currentTarget);
    const read = key => String(form.get(key) ?? '').trim();
    const academicRecords = academic.filter(row => row.selected).map(({ id }) => {
      const diploma = read(`diploma-${id}`).replace(/:/g, ' –');
      const score = read(`score-${id}`);
      const details = [read(`specialty-${id}`), read(`year-${id}`), read(`school-${id}`)]
        .filter(Boolean).join(' · ');
      return { diploma, score, maxScore: '20', details };
    }).filter(record => record.diploma);
    const jobs = experience.map(({ id }) => {
      const start = read(`start-${id}`);
      const end = read(`end-${id}`);
      const ongoing = form.has(`ongoing-${id}`);
      return { role: read(`role-${id}`), description: read(`description-${id}`), start, end, ongoing };
    });
    if (jobs.some(job => !job.ongoing && job.start && job.end && Number(job.end) < Number(job.start))) {
      setError('L’année de fin d’une expérience doit suivre son année de début.');
      return;
    }

    const status = read('status');
    const languageRecords = languages.map(([language]) => ({
      language, level: read(`level-${language}`), certificate: read(`certificate-${language}`),
    })).filter(record => record.level || record.certificate);
    const note = [
      read('age') && `Âge déclaré : ${read('age')} ans`,
      read('city') && `Ville actuelle : ${read('city')}`,
      status && `Situation actuelle : ${statuses.find(([value]) => value === status)?.[1]}`,
      read('changeField') && `Ouverture à une réorientation basée sur l’expérience : ${read('changeField')}`,
      ...jobs.map(({ role, description, start, end, ongoing }) => {
        const period = [start, ongoing ? 'En cours' : end].filter(Boolean).join(' – ');
        const detail = [role, period, description].filter(Boolean).join(' · ');
        return detail && `Expérience : ${detail}`;
      }),
      read('crmNote') && `Suivi CRM :\n${read('crmNote')}`,
    ].filter(Boolean).join('\n');

    saving.current = true;
    setBusy(true);
    setError('');
    let recordId;
    try {
      recordId = await createLeadProspect({
        firstName: read('firstName'),
        lastName: read('lastName'),
        email: read('email'),
        phone: read('phone'),
        interestLevel: read('interestLevel'),
        profile: {
          currentStatus: airtableStatuses.some(([value]) => value === status) ? status : '',
          obtainedDiploma: [...new Set(academicRecords.map(record => record.diploma).filter(diploma => diplomas.includes(diploma)))],
          academicRecords,
          languages: languageRecords.filter(record => record.level !== 'Aucun' || record.certificate).map(record => record.language),
          languageRecords,
          note,
        },
        preferences: {
          programLanguages: form.getAll('programLanguage'),
          fieldOfStudyPrimary: read('interests'),
        },
      });
    } catch (err) {
      setError(err.message || 'Impossible d’enregistrer le lead.');
      return;
    } finally {
      saving.current = false;
      setBusy(false);
    }
    onSaved(recordId);
  }

  return (
    <Modal title={title} size="xl" onClose={close}
      footer={<div className="flex flex-wrap items-center justify-between gap-3">
        <ErrorMessage>{error}</ErrorMessage>
        <div className="ml-auto flex gap-2">
          <button type="button" className={buttonClass} onClick={close} disabled={busy}>Annuler</button>
          <button type="submit" form={formId} className={primaryClass} disabled={busy}>
            {busy ? 'Enregistrement…' : 'Enregistrer le lead'}
          </button>
        </div>
      </div>}>
      <form id={formId} onSubmit={submit}>
        <fieldset disabled={busy} className="space-y-4">
          <Section title="Identité et situation actuelle">
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
              <LeadInput label="Prénom" name="firstName" defaultValue={initial.firstName} required autoComplete="given-name" maxLength={150} />
              <LeadInput label="Nom" name="lastName" defaultValue={initial.lastName} required autoComplete="family-name" maxLength={150} />
              <LeadInput label="Âge" name="age" defaultValue={initial.age} type="number" min="1" max="120" />
              <LeadInput label="Ville actuelle" name="city" defaultValue={initial.city} autoComplete="address-level2" maxLength={150} />
              <LeadInput label="Téléphone / WhatsApp" name="phone" defaultValue={initial.phone} type="tel" autoComplete="tel" maxLength={60} />
              <LeadInput label="Email" name="email" defaultValue={initial.email} type="email" autoComplete="email" maxLength={254} />
              <div className="sm:col-span-2">
                <Field label="Activité actuelle"><LeadSelect name="status" options={statuses} /></Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Niveau d’intérêt">
                  <LeadSelect name="interestLevel" defaultValue={initial.interestLevel}
                    options={INTEREST_LEVELS.map(({ value, emoji }) => [value, `${emoji} ${value}`])} />
                </Field>
              </div>
            </div>
          </Section>

          <Section title="Parcours académique">
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Diplômes obtenus</legend>
              <div className="flex flex-wrap gap-2">
                {academic.filter(row => row.diploma).map(({ id, diploma, selected }) => (
                  <PillButton key={id} selected={selected} onClick={() => {
                    setAcademic(rows => rows.map(row => row.id === id ? { ...row, selected: !row.selected } : row));
                  }}>{diploma === 'Engineering Degree' ? 'Ingénieur' : diploma}</PillButton>
                ))}
                <RowAction label="Autre diplôme" onClick={() => setAcademic([...academic, { id: nextId.current++, selected: true }])} />
              </div>
            </fieldset>

            {academic.some(row => row.selected) && <h4 className="text-sm font-medium text-text-muted">Détails des diplômes</h4>}
            {academic.map(({ id, diploma, selected }) => (
              <fieldset key={id} hidden={!selected} disabled={!selected} className="rounded-xl border border-border bg-canvas p-3 sm:p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  {diploma ? (
                    <>
                      <span className="text-sm font-semibold text-navy">{diploma === 'Engineering Degree' ? 'Ingénieur' : diploma}</span>
                      <input type="hidden" name={`diploma-${id}`} value={diploma} />
                    </>
                  ) : (
                    <>
                      <LeadInput label="Diplôme" name={`diploma-${id}`} required maxLength={100} autoFocus />
                      <RowAction remove label="Retirer ce diplôme" onClick={() => setAcademic(rows => rows.filter(row => row.id !== id))} />
                    </>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1.25fr]">
                  <LeadInput label="Spécialité" name={`specialty-${id}`} maxLength={150} />
                  <LeadInput label="Année" name={`year-${id}`} type="number" min="1900" max={year + 1} />
                  <LeadInput label="Moyenne / 20" name={`score-${id}`} type="number" min="0" max="20" step="any" />
                  <Field label="Établissement">
                    <LeadSelect name={`school-${id}`} options={['Public', 'Privé']} placeholder="—" />
                  </Field>
                </div>
              </fieldset>
            ))}
          </Section>

          <Section title="Expérience professionnelle" action={
            <RowAction label="Ajouter une expérience" onClick={() => setExperience([...experience, { id: nextId.current++ }])} />
          }>
            {experience.length > 0 ? (
              <Rows label="Expériences professionnelles" columns={[
                ['Poste ou stage', 'w-1/5'], ['Description'], ['Début', 'w-24'],
                ['Fin', 'w-24'], ['Actions', 'w-14'],
              ]}>
                {experience.map(({ id, ongoing }) => (
                  <tr key={id} className={rowClass}>
                    <Cell label="Poste ou stage" wide><TextInput aria-label="Poste ou stage" name={`role-${id}`} maxLength={150} autoFocus /></Cell>
                    <Cell label="Description" wide><TextArea aria-label="Description de l’expérience" name={`description-${id}`} rows={1} maxLength={1000} className="min-h-11" /></Cell>
                    <Cell label="Début"><TextInput aria-label="Année de début" name={`start-${id}`} type="number" min="1900" max={year} /></Cell>
                    <Cell label="Fin">
                      <TextInput aria-label="Année de fin" name={`end-${id}`} type="number" min="1900" max={year} disabled={ongoing} />
                      <label className="mt-1 flex min-h-7 items-center gap-1.5 whitespace-nowrap text-xs">
                        <input type="checkbox" name={`ongoing-${id}`} checked={!!ongoing} onChange={event => {
                          const checked = event.target.checked;
                          setExperience(rows => rows.map(row => row.id === id ? { ...row, ongoing: checked } : row));
                        }} /> En cours
                      </label>
                    </Cell>
                    <Cell><RowAction remove label="Retirer cette expérience" onClick={() => setExperience(rows => rows.filter(row => row.id !== id))} /></Cell>
                  </tr>
                ))}
              </Rows>
            ) : <p className="text-sm text-text-muted">Aucune expérience renseignée.</p>}
          </Section>

          <Section title="Langues et projet d’études">
            <div className="grid items-start gap-4 md:grid-cols-[3fr_2fr]">
              <Rows label="Niveaux et certificats" columns={ [['Langue', 'w-20'], ['Niveau', 'w-32'], ['Certificat officiel']] }>
                {languages.map(([language, label]) => (
                  <tr key={language} className={rowClass}>
                    <th scope="row" className="col-span-2 block text-sm font-semibold md:table-cell md:px-1.5 md:align-middle">{label}</th>
                    <Cell label="Niveau"><LeadSelect aria-label={`Niveau en ${label.toLowerCase()}`} name={`level-${language}`} options={levels} placeholder="—" /></Cell>
                    <Cell label="Certificat officiel"><TextInput aria-label={`Certificat en ${label.toLowerCase()}`} name={`certificate-${language}`} maxLength={100}
                      placeholder={language === 'English' ? 'IELTS, TOEFL…' : 'CILS, CELI…'} /></Cell>
                  </tr>
                ))}
              </Rows>
              <div className="space-y-3">
                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium">Langue souhaitée pour les études</legend>
                  <div className="flex flex-wrap gap-2">
                    {languages.map(([language, label]) => (
                      <label key={language} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/10">
                        <input type="checkbox" name="programLanguage" value={language === 'English' ? 'EN' : 'IT'} /> {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <LeadInput label="Domaines ou métiers d’intérêt" name="interests" defaultValue={initial.interests} maxLength={1000} />
                {initial.note !== undefined && <Field label="Suivi CRM (note et appels)">
                  <TextArea name="crmNote" defaultValue={initial.note} rows={5} maxLength={5000} />
                </Field>}
                <Field label="Ouvert à changer de domaine grâce à son expérience ?">
                  <LeadSelect name="changeField" options={['Oui', 'Non', 'À discuter']} />
                </Field>
              </div>
            </div>
          </Section>
        </fieldset>
      </form>
    </Modal>
  );
}
